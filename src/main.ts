// SPDX-License-Identifier: AGPL-3.0-or-later
// 插件的入口：命令、右键菜单、侧边栏的印、播放条、状态栏、系统的媒体键，把笔记交给朗读稿、朗读稿交给 Narrator、
// 念到哪句在编辑器（CodeMirror 的标记）或阅读视图（Custom Highlight）里标到哪句；存成 MP3 也从这里开始。
import { addIcon, App, Editor, FileSystemAdapter, MarkdownFileInfo, MarkdownView, Menu, Modal, Notice, Plugin, Setting, TFile } from 'obsidian'
import type { EditorView } from '@codemirror/view'
import { EdgeTts } from './edge/edge'
import { connectWs } from './edge/socket'
import { beginTracking, clearSpeaking, highlightExtension, mapRange, scrollToSpeaking, showSpeaking } from './editor/highlight'
import { markRange } from './script/mark'
import { xun } from '../vendor/hanxunreader/tauri/ui/src/xun'
import { redrawBrush } from './editor/brush-layer'
import { clearInkLevel, INK_FORMS, inkClass, setInkForm, setInkLevel } from './ink'
import { snippet } from './export/name'
import { freeName, mp3Folder } from './export/place'
import { Cancelled, charsOf, estimateSecs, makeMp3, MP3_LONG, planParts } from './export/mp3'
import { t } from './i18n'
import { NoteImages } from './images/note-images'
import { PreviewHighlight } from './preview/highlight'
import { Line, noteScript } from './script/markdown'
import { readSettings, Settings } from './settings'
import { Narrator } from './speak/narrator'
import { GLYPH_PATH, ICON_ID, ICON_SVG } from './ui/icon'
import { PlayBar } from './ui/playbar'
import { AloudSettingTab } from './ui/settings-tab'

/** 正在念的这一次：哪个视图里的哪篇笔记 */
interface Session {
  mv: MarkdownView
  file: TFile | null
  cm: EditorView | null
}

/** 一篇笔记里要念、要存的那几句 */
interface Picked {
  lines: Line[]
  from: number
  to: number
  /** 是选中的那一段（不是从光标处、整篇） */
  selection: boolean
}

interface ExportInsertion {
  view: MarkdownView
  editor: Editor
  at: ReturnType<Editor['getCursor']> | null
  snapshot: string
}

/** 墨线的粗细最多隔这么久改一次（平滑过的音量本来就是 50 毫秒一格） */
const INK_EVERY_MS = 80

export default class HanXunAloud extends Plugin {
  prefs!: Settings
  edge!: EdgeTts
  private narrator!: Narrator
  private bar!: PlayBar
  private readonly preview = new PreviewHighlight()
  private session: Session | null = null
  private status!: HTMLElement
  private statusText!: HTMLElement
  private ribbon!: HTMLElement
  private exporting: AbortController | null = null
  /** 这一次念的时候记过的句子（下标），同一句不记两回 */
  private readonly marked = new Set<number>()

  /** 装不上时别悄悄消失：弹一句话、在控制台里留下原因（2026-11-18 插件整个不见了，看不出是哪里抛的错） */
  async onload(): Promise<void> {
    try {
      await this.setup()
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      console.error('[hanxun-aloud] 装载失败 / failed to load', e)
      new Notice(`汉埙朗读没装上 / HanXun Aloud failed to load: ${msg}`, 0)
      throw e
    }
  }

  private async setup(): Promise<void> {
    this.prefs = readSettings(await this.loadData())
    this.edge = new EdgeTts({
      connect: connectWs,
      route: this.prefs.edgeRoute,
      onRoute: (r) => {
        this.prefs.edgeRoute = r
        void this.saveSettings()
      },
    })
    this.narrator = new Narrator(this.edge, () => this.prefs, {
      onLine: (i) => this.onLine(i),
      onEnd: () => this.onEnd(),
      onError: (kind, msg) => {
        new Notice(kind === 'synth' ? t('edgeDown', msg) : t('playFailed', msg), 8000)
        console.warn('[hanxun-aloud]', kind, msg)
        this.onEnd()
      },
      onPause: () => this.refreshUi(),
      onSource: (system, msg) => {
        new Notice(system ? t('fellBack', msg) : t('backToEdge'), system ? 8000 : 4000)
        this.refreshUi()
      },
    })
    this.bar = new PlayBar({
      toggle: () => this.togglePause(),
      prev: () => this.narrator.jump(this.narrator.cur - 1),
      next: () => this.narrator.jump(this.narrator.cur + 1),
      jump: (i) => this.narrator.jump(i),
      stop: () => this.narrator.stop(),
      exportMp3: () => this.exportReading(),
      setRate: (r) => void this.setRate(r),
      mark: () => this.mark(),
      locate: () => this.locate(),
      ink: (v) => this.ink(v),
      textOf: (i) => this.narrator.lines[i]?.text ?? '',
    }, (now) => this.narrator.level(now))

    addIcon(ICON_ID, ICON_SVG)
    this.ribbon = this.addRibbonIcon(ICON_ID, t('ribbonRead'), () => {
      if (this.narrator.active) this.narrator.stop()
      else this.readActive('cursor')
    })
    this.ribbon.addClass('hanxun-aloud-ribbon')
    this.status = this.addStatusBarItem()
    this.status.addClass('hanxun-aloud-status')
    this.status.onClickEvent(() => this.togglePause())
    // 状态栏上「朗读 3/40」前面一枚小印（汉埙阅读底栏「朗读」前也有一枚）
    const tiny = this.status.createSvg('svg', { cls: 'hanxun-aloud-tiny-seal', attr: { viewBox: '0 0 80 80', 'aria-hidden': 'true' } })
    tiny.createSvg('rect', { attr: { x: 3, y: 3, width: 74, height: 74, rx: 10 } })
    tiny.createSvg('path', { attr: { d: GLYPH_PATH } })
    this.statusText = this.status.createSpan()
    this.refreshUi()

    const hx = highlightExtension()
    this.registerEditorExtension(hx.extensions)
    // 编辑器里画不了毛笔（CodeMirror 太老）：选了毛笔的，编辑器里退成细线，阅读视图里照样是毛笔
    this.noEditorBrush = !hx.brush
    // 墨线的样子挂在 body 的类上：主窗口现在就挂；拖出去的独立窗口等 Obsidian 把标签页都摆好了再挂，以后新开的跟着挂。
    // 不在 onload 里一个个去翻标签页：Obsidian 刚启动时标签页还没摆好，翻到没准备好的就抛错，整个插件装不上
    this.markBody(this.ribbon.doc.body)
    this.app.workspace.onLayoutReady(() => {
      this.applyInk()
      this.greet()
    })
    this.registerEvent(this.app.workspace.on('window-open', (w) => this.markBody(w.doc.body)))
    this.addCommand({ id: 'read', name: t('cmdRead'), callback: () => this.readActive('cursor') })
    this.addCommand({ id: 'read-note', name: t('cmdReadAll'), callback: () => this.readActive('top') })
    this.addCommand({ id: 'pause', name: t('cmdPause'), checkCallback: (c) => this.whenReading(c, () => this.togglePause()) })
    this.addCommand({ id: 'stop', name: t('cmdStop'), checkCallback: (c) => this.whenReading(c, () => this.narrator.stop()) })
    this.addCommand({ id: 'previous', name: t('barPrev'), checkCallback: (c) => this.whenReading(c, () => this.narrator.jump(this.narrator.cur - 1)) })
    this.addCommand({ id: 'next', name: t('barNext'), checkCallback: (c) => this.whenReading(c, () => this.narrator.jump(this.narrator.cur + 1)) })
    this.addCommand({ id: 'locate', name: t('barLocate'), checkCallback: (c) => this.whenReading(c, () => this.locate()) })
    this.addCommand({ id: 'mark', name: t('barMark'), checkCallback: (c) => this.whenReading(c, () => {
      this.mark()
      this.bar.stamp()
    }) })
    this.addCommand({ id: 'export-mp3', name: t('cmdMp3'), callback: () => this.exportActive() })
    const noteImages = new NoteImages(this)
    this.addCommand({ id: 'localize-images', name: t('cmdLocalizeImages'), editorCheckCallback: (checking, editor, info) => {
      // 图片功能关着时命令面板里不出现
      if (!this.prefs.imageTools) return false
      if (!checking) void noteImages.localize(editor, info)
      return true
    } })
    this.registerEvent(this.app.workspace.on('editor-menu', (menu, editor, info) => {
      this.fillMenu(menu, editor, info)
      noteImages.fillMenu(menu, editor, info)
    }))
    this.addSettingTab(new AloudSettingTab(this.app, this))
  }

  onunload(): void {
    this.exporting?.abort()
    for (const body of this.bodies()) {
      for (const f of INK_FORMS) body.removeClass(inkClass(f))
      body.removeClass('hanxun-aloud-no-cm-brush')
    }
    this.narrator.stop()
    this.bar.unmount()
    this.preview.reset()
    this.clearMedia()
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.prefs)
  }

  /** 语速改了（播放条、设置页）：存下来，后面先合成好的几句按新的重来 */
  async setRate(rate: number): Promise<void> {
    this.prefs.rate = rate
    await this.saveSettings()
    this.narrator.refresh()
    this.refreshUi()
  }

  /** 墨线的样子、起伏改了（设置页）：换 body 上的类，正在念的那句按新的样子重画 */
  applyInk(): void {
    for (const body of this.bodies()) this.markBody(body)
    const s = this.session
    if (s?.cm) redrawBrush(s.cm)
    if (this.narrator.active) this.onLine(this.narrator.cur)
  }

  private noEditorBrush = false

  /** 每装上一个新版本说一声：装上了、在哪里点。也让人一眼看出插件到底装没装上（2026-11-18 那次就看不出来） */
  private greet(): void {
    const key = 'hanxun-aloud-greeted'
    if (this.app.loadLocalStorage(key) === this.manifest.version) return
    this.app.saveLocalStorage(key, this.manifest.version)
    new Notice(t('greet', this.manifest.version), 10000)
  }

  /** 一个窗口的 body 挂上墨线的样子 */
  private markBody(body: HTMLElement): void {
    setInkForm(body, this.prefs.inkForm)
    body.toggleClass('hanxun-aloud-no-cm-brush', this.noEditorBrush)
  }

  /** 主窗口和每个拖出去的独立窗口的 body（侧边栏的印在主窗口里） */
  private bodies(): Set<HTMLElement> {
    const out = new Set<HTMLElement>([this.ribbon.doc.body])
    this.app.workspace.iterateAllLeaves((leaf) => {
      const body = (leaf.view as { containerEl?: HTMLElement } | undefined)?.containerEl?.doc.body
      if (body) out.add(body)
    })
    return out
  }

  /** 音色改了（设置页） */
  voicesChanged(): void {
    this.narrator.refresh()
  }

  private whenReading(checking: boolean, f: () => void): boolean {
    if (!this.narrator.active) return false
    if (!checking) f()
    return true
  }

  /** 编辑器的右键菜单：有选中的读选中的，没有就从这里读；有选中的多一项「选中的存成 MP3」，「整篇存成 MP3」一直在；念着时多一项停 */
  private fillMenu(menu: Menu, editor: Editor, info: MarkdownView | MarkdownFileInfo): void {
    if (!this.prefs.contextMenu || !(info instanceof MarkdownView)) return
    const selected = editor.somethingSelected()
    const item = (title: string, f: () => void) => menu.addItem((m) => m.setTitle(title).setIcon(ICON_ID).setSection('hanxun-aloud').onClick(f))
    if (this.narrator.active) item(t('cmdStop'), () => this.narrator.stop())
    item(t(selected ? 'menuRead' : 'menuReadHere'), () => this.read(info, 'cursor'))
    if (selected) item(t('menuMp3Sel'), () => this.exportFrom(info, 'selection'))
    item(t('menuMp3Note'), () => this.exportFrom(info, 'note'))
  }

  /** 这篇笔记里要念的几句：top 从头读；cursor 有选中就只读选中的那几句，没有就从光标所在的那句读起（阅读视图里从头读） */
  private pick(mv: MarkdownView, where: 'top' | 'cursor'): Picked | null {
    const editor = mv.editor
    const lines = noteScript(editor.getValue())
    if (lines.length === 0) return null
    let from = 0
    let to = lines.length
    let selection = false
    if (where === 'cursor' && mv.getMode() === 'source') {
      const a = editor.posToOffset(editor.getCursor('from'))
      const b = editor.posToOffset(editor.getCursor('to'))
      from = lines.findIndex((l) => l.end > a)
      if (b > a) {
        selection = true
        to = lines.findIndex((l) => l.start >= b)
        if (to < 0) to = lines.length
      }
      if (selection && (from < 0 || from >= to)) return null
      if (from < 0 || from >= to) {
        from = 0
        to = lines.length
        selection = false
      }
    }
    return { lines, from, to, selection }
  }

  private readActive(where: 'top' | 'cursor'): void {
    const mv = this.app.workspace.getActiveViewOfType(MarkdownView)
    if (!mv) {
      new Notice(t('noNote'))
      return
    }
    this.read(mv, where)
  }

  private read(mv: MarkdownView, where: 'top' | 'cursor'): void {
    const picked = this.pick(mv, where)
    if (!picked) {
      new Notice(t('nothing'))
      return
    }
    this.endSession()
    // Obsidian 的编辑器底下是 CodeMirror 6，公开的类型里没写，各家插件都这样取
    const cm = (mv.editor as unknown as { cm?: EditorView }).cm ?? null
    this.session = { mv, file: mv.file, cm }
    if (cm) beginTracking(cm)
    this.marked.clear()
    this.bar.mount(mv.contentEl)
    this.narrator.start(picked.lines, picked.from, picked.to)
    this.setMedia()
    this.refreshUi()
  }

  private onLine(i: number): void {
    const line = this.narrator.lines[i]
    const s = this.session
    this.refreshUi()
    // 同一个标签页里换了别的笔记：照旧念，但不在别的笔记上乱标
    if (!line || !s || s.mv.file !== s.file) return
    if (s.mv.getMode() === 'preview') {
      if (s.cm) clearSpeaking(s.cm)
      const root = s.mv.previewMode.containerEl
      // 阅读视图只渲染看得见附近的几段，念到的那句不在里面就不标，也不滚过去（要看点「定位」）
      this.preview.show(root, line.text)
    } else {
      this.preview.clear()
      if (s.cm) showSpeaking(s.cm, line.start, line.end)
    }
  }

  private onEnd(): void {
    this.endSession()
    this.refreshUi()
  }

  private endSession(): void {
    for (const h of this.inkHosts) clearInkLevel(h)
    this.inkHosts = []
    this.inkV = -1
    const s = this.session
    if (s?.cm) clearSpeaking(s.cm)
    this.preview.reset()
    this.bar.unmount()
    this.session = null
    this.clearMedia()
  }

  private togglePause(): void {
    if (!this.narrator.active) return
    if (this.narrator.paused) this.narrator.resume()
    else this.narrator.pause()
  }

  private refreshUi(): void {
    const n = this.narrator
    this.status.toggleClass('is-active', n.active)
    this.status.toggleClass('is-paused', n.active && n.paused)
    this.statusText.setText(n.active ? t(n.paused ? 'statusPaused' : 'statusReading', n.cur - n.first + 1, n.stopAt - n.first) : '')
    this.ribbon?.setAttribute('aria-label', t(n.active ? 'ribbonStop' : 'ribbonRead'))
    this.ribbon?.toggleClass('is-active', n.active)
    if (n.active) {
      this.bar.update({ cur: n.cur, first: n.first, end: n.stopAt, paused: n.paused, system: n.system, rate: this.prefs.rate, title: this.session?.file?.basename ?? '' })
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = n.paused ? 'paused' : 'playing'
    }
  }

  /** 键盘上的播放、暂停、上一首、下一首键和系统的媒体控制 */
  private setMedia(): void {
    if (!('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    ms.metadata = new MediaMetadata({ title: this.session?.file?.basename ?? t('name'), artist: t('name') })
    ms.setActionHandler('play', () => this.narrator.resume())
    ms.setActionHandler('pause', () => this.narrator.pause())
    ms.setActionHandler('stop', () => this.narrator.stop())
    ms.setActionHandler('previoustrack', () => this.narrator.jump(this.narrator.cur - 1))
    ms.setActionHandler('nexttrack', () => this.narrator.jump(this.narrator.cur + 1))
  }

  private clearMedia(): void {
    if (!('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    ms.metadata = null
    for (const a of ['play', 'pause', 'stop', 'previoustrack', 'nexttrack'] as const) ms.setActionHandler(a, null)
  }

  /** 「定位」：滚到念到的那句，只滚这一次（念的时候不自己跟着滚，作者 2026-11-17） */
  private locate(): void {
    const n = this.narrator
    const s = this.session
    const line = n.lines[n.cur]
    if (!n.active || !s || !line || s.mv.file !== s.file) return
    if (s.mv.getMode() === 'preview') {
      if (!this.preview.scrollTo()) {
        // 那一段还没渲染出来：先让 Obsidian 滚到那一行，渲染出来再标、再滚到中间
        s.mv.previewMode.applyScroll(s.mv.editor.offsetToPos(line.start).line)
        window.setTimeout(() => {
          if (this.session !== s || s.mv.file !== s.file || s.mv.getMode() !== 'preview') return
          if (n.lines[n.cur] === line && this.preview.show(s.mv.previewMode.containerEl, line.text)) this.preview.scrollTo()
        }, 200)
      }
    } else if (s.cm) {
      scrollToSpeaking(s.cm, line.start, line.end)
    }
  }

  /** 墨线跟着声音：每秒最多改十来次、变化小的不改，只设在念到那句附近（编辑器、阅读视图里那一段），不碰 body */
  private inkAt = 0
  private inkV = -1
  private inkHosts: HTMLElement[] = []
  private ink(v: number): void {
    const now = performance.now()
    if (now - this.inkAt < INK_EVERY_MS || Math.abs(v - this.inkV) < 0.03) return
    this.inkAt = now
    this.inkV = v
    const s = this.session
    const hosts = !s ? [] : s.mv.getMode() === 'preview' ? this.preview.inkHosts() : s.cm ? [s.cm.dom] : []
    for (const h of this.inkHosts) if (!hosts.includes(h)) clearInkLevel(h)
    for (const h of hosts) setInkLevel(h, v)
    this.inkHosts = hosts
  }

  /** 「记」：正在念的这句和前一句标成 ==高亮==，响一声埙音。同一句记过不再记；标不了的（格式会坏、跨行）跳过 */
  private mark(): void {
    const n = this.narrator
    const s = this.session
    xun()
    if (!n.active || !s?.cm || s.mv.file !== s.file) return
    const cm = s.cm
    const text = cm.state.doc.toString()
    const inserts: number[] = []
    for (const i of [n.cur - 1, n.cur]) {
      const line = n.lines[i]
      if (!line || i < n.first || this.marked.has(i)) continue
      const [a, b] = mapRange(cm, line.start, line.end)
      const r = markRange(text, a, b)
      this.marked.add(i)
      if (r) inserts.push(r[0], r[1])
    }
    if (inserts.length > 0) cm.dispatch({ changes: inserts.map((at) => ({ from: at, insert: '==' })) })
  }

  // ---- 存成 MP3 ----

  private exportActive(): void {
    const mv = this.app.workspace.getActiveViewOfType(MarkdownView)
    if (!mv) {
      new Notice(t('noNote'))
      return
    }
    this.exportFrom(mv)
  }

  /** 存成 MP3：selection 只存选中的那几句（没选就整篇），note 存整篇；auto 有选中就选中的、没有就整篇（命令用） */
  private exportFrom(mv: MarkdownView, scope: 'selection' | 'note' | 'auto' = 'auto'): void {
    const picked = this.pick(mv, scope === 'note' ? 'top' : 'cursor')
    if (!picked || !mv.file || (scope === 'selection' && !picked.selection)) {
      new Notice(t('nothing'))
      return
    }
    const selection = picked.selection && scope !== 'note'
    const lines = selection ? picked.lines.slice(picked.from, picked.to) : picked.lines
    const at = selection ? mv.editor.getCursor('to') : null
    void this.saveMp3(lines, mv.file, selection, { view: mv, editor: mv.editor, at, snapshot: mv.editor.getValue() })
  }

  /** 播放条上的「存成 MP3」：存正在读的这一段 */
  private exportReading(): void {
    const n = this.narrator
    const s = this.session
    if (!n.active || !s?.file) return
    const whole = n.first === 0 && n.stopAt === n.lines.length
    void this.saveMp3(n.lines.slice(n.first, n.stopAt), s.file, !whole, null)
  }

  private async saveMp3(lines: Line[], file: TFile, selection: boolean, insert: ExportInsertion | null): Promise<void> {
    if (this.exporting) {
      new Notice(t('mp3Busy'))
      return
    }
    const parts = planParts(lines, this.prefs)
    if (parts.length === 0) {
      new Notice(t('nothing'))
      return
    }
    const chars = charsOf(parts)
    const controller = new AbortController()
    this.exporting = controller
    const { signal } = controller
    if (chars > MP3_LONG && !(await confirm(this.app, t('mp3Long', chars, Math.round(estimateSecs(parts, this.prefs.rate) / 60), parts.length)))) {
      this.exporting = null
      return
    }
    const frag = createFragment()
    const text = frag.createSpan({ text: t('mp3Progress', 0, parts.length) })
    const stop = frag.createEl('button', { text: t('mp3Stop'), cls: 'hanxun-aloud-notice-btn' })
    stop.addEventListener('click', (e) => {
      e.stopPropagation()
      stop.disabled = true
      controller.abort()
    })
    const progress = new Notice(frag, 0)
    try {
      const mp3 = await makeMp3(parts, {
        synth: (tx, v, r) => this.edge.synth(tx, v, r, signal),
        rate: this.prefs.rate,
        onProgress: (d, n) => text.setText(t('mp3Progress', d, n)),
        signal,
      })
      const name = `${file.basename}${selection ? ` - ${snippet(lines)}` : ''}.mp3`
      const path = await this.mp3Path(name, file)
      if (signal.aborted) throw new Cancelled()
      stop.disabled = true
      const saved = await this.app.vault.createBinary(path, mp3.slice().buffer)
      progress.hide()
      this.announceSaved(saved, file, insert)
    } catch (e) {
      progress.hide()
      if (e instanceof Cancelled) new Notice(t('mp3Cancelled'))
      else new Notice(t('mp3Failed', e instanceof Error ? e.message : String(e)), 8000)
    } finally {
      this.exporting = null
    }
  }

  /** 存到哪：设置里填了文件夹就放那里（没有就建），没填照 Obsidian 的附件设置 */
  private async mp3Path(name: string, file: TFile): Promise<string> {
    const folder = mp3Folder(this.prefs.mp3Folder, file.path)
    if (folder === null) return this.app.fileManager.getAvailablePathForAttachment(name, file.path)
    if (folder !== '' && !this.app.vault.getFolderByPath(folder)) await this.app.vault.createFolder(folder)
    return freeName(folder, name, (p) => this.app.vault.getAbstractFileByPath(p) !== null)
  }

  /** 存好了：告诉一声，给两个按钮，插入到笔记（选中那段所在行的后面，没选就光标那行后面）、打开听 */
  private announceSaved(saved: TFile, from: TFile, insert: ExportInsertion | null): void {
    const frag = createFragment()
    frag.createSpan({ text: t('mp3Done', saved.name) + (this.prefs.rate > 2 ? t('mp3Fast') : '') })
    const row = frag.createDiv({ cls: 'hanxun-aloud-notice-row' })
    const notice = new Notice(frag, 12000)
    if (insert) {
      row.createEl('button', { text: t('mp3Insert'), cls: 'hanxun-aloud-notice-btn' }).addEventListener('click', (e) => {
        e.stopPropagation()
        if (insert.view.file !== from || insert.view.editor !== insert.editor || insert.editor.getValue() !== insert.snapshot) {
          new Notice(t('mp3NoteChanged'))
          return
        }
        const link = '!' + this.app.fileManager.generateMarkdownLink(saved, from.path)
        const at = insert.at ?? insert.editor.getCursor('to')
        insert.editor.replaceRange(`\n${link}\n`, { line: at.line, ch: insert.editor.getLine(at.line).length })
        notice.hide()
      })
    }
    row.createEl('button', { text: t('mp3Open'), cls: 'hanxun-aloud-notice-btn' }).addEventListener('click', (e) => {
      e.stopPropagation()
      void this.app.workspace.getLeaf('tab').openFile(saved)
      notice.hide()
    })
    const full = fullPath(this.app, saved)
    if (full) {
      row.createEl('button', { text: t('mp3Reveal'), cls: 'hanxun-aloud-notice-btn' }).addEventListener('click', (e) => {
        e.stopPropagation()
        revealInFolder(full)
        notice.hide()
      })
    }
  }
}

/** 库在本机磁盘上时给出文件的完整路径，别的情况（没有本机文件系统）给 null，不出这个按钮 */
function fullPath(app: App, file: TFile): string | null {
  const adapter = app.vault.adapter
  return adapter instanceof FileSystemAdapter ? adapter.getFullPath(file.path) : null
}

/** 在系统的文件管理器里打开所在文件夹，并选中这个文件 */
function revealInFolder(path: string): void {
  try {
    // Electron 只能这样拿，插件本来就只给电脑版
    const { shell } = require('electron') as { shell: { showItemInFolder(p: string): void } }
    shell.showItemInFolder(path)
  } catch (e) {
    new Notice(t('mp3RevealFailed', e instanceof Error ? e.message : String(e)))
  }
}

/** 问一句，点「存」给 true */
function confirm(app: App, message: string): Promise<boolean> {
  return new Promise((resolve) => {
    let answered = false
    const modal = new Modal(app)
    modal.contentEl.createEl('p', { text: message })
    new Setting(modal.contentEl)
      .addButton((b) => b.setButtonText(t('mp3Cancel')).onClick(() => modal.close()))
      .addButton((b) => b.setButtonText(t('mp3Go')).setCta().onClick(() => {
        answered = true
        modal.close()
      }))
    modal.onClose = () => resolve(answered)
    modal.open()
  })
}
