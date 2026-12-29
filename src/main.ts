// SPDX-License-Identifier: AGPL-3.0-or-later
// 插件的入口：命令、右键菜单、侧边栏的印、播放条、状态栏、系统的媒体键，把笔记交给朗读稿、朗读稿交给 Narrator、
// 念到哪句在编辑器（CodeMirror 的标记）或阅读视图（Custom Highlight）里标到哪句；存成 MP3 也从这里开始。
import { addIcon, App, Editor, FileSystemAdapter, MarkdownFileInfo, MarkdownView, Menu, Modal, Notice, Plugin, Setting, TAbstractFile, TFile, TFolder, WorkspaceLeaf } from 'obsidian'
import type { EditorView } from '@codemirror/view'
import { EdgeTts } from './edge/edge'
import { connectWs } from './edge/socket'
import { beginTracking, clearSpeaking, highlightExtension, keepTracking, mapRange, scrollToSpeaking, showSpeaking } from './editor/highlight'
import { markChanges, markRange } from './script/mark'
import { xun } from '../vendor/hanxunreader/tauri/ui/src/xun'
import { redrawBrush } from './editor/brush-layer'
import { clearInkLevel, INK_FORMS, inkClass, setInkForm, setInkLevel } from './ink'
import { snippet } from './export/name'
import { freeName, mp3Folder, takenIn } from './export/place'
import { Cancelled, charsOf, estimateSecs, makeMp3, MP3_LONG, planParts } from './export/mp3'
import { t } from './i18n'
import { ImageInteractions } from './images/image-interact'
import { NoteImages } from './images/note-images'
import { PreviewHighlight } from './preview/highlight'
import { Line, noteScript } from './script/markdown'
import { adoptSettings, readSettings, Settings } from './settings'
import { Narrator } from './speak/narrator'
import { GLYPH_PATH, ICON_ID, ICON_SVG } from './ui/icon'
import { PlayBar } from './ui/playbar'
import { AloudSettingTab } from './ui/settings-tab'
import { addNotes, chapterStarts, deletePath, moveItem, nextChapter, previousChapter, removeAt, renamePath } from './playlist/playlist'
import { claimTab, ListPlayer, pickTab } from './playlist/player'
import { AddFolderModal, PLAYLIST_VIEW, playlistView } from './ui/playlist-view'
import type { PlaylistHost } from './ui/playlist-view'

/** 正在念的这一次：哪个视图里的哪篇笔记 */
interface Session {
  mv: MarkdownView
  file: TFile | null
  cm: EditorView | null
  /** 开始念那一刻的原文（朗读稿的位置都是它里面的） */
  src: string
  /** 从朗读列表里念的第几篇；不是从列表念的为 -1 */
  listAt: number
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
  private imageInteract!: ImageInteractions
  private readonly preview = new PreviewHighlight()
  private session: Session | null = null
  private status!: HTMLElement
  private statusText!: HTMLElement
  private ribbon!: HTMLElement
  private exporting: AbortController | null = null
  /** 这一次念的时候记过的句子（下标），同一句不记两回 */
  private readonly marked = new Set<number>()
  /** 这篇笔记里每一章从哪开始（标题的位置），「上一章」「下一章」用 */
  private chapters: number[] = []
  /** 念列表时插件自己开的那一页，和插件放进去的那篇（只换这一页，用户的标签页不动） */
  private listTab: { leaf: WorkspaceLeaf, file: TFile } | null = null
  private readonly player = new ListPlayer<TFile, MarkdownView>({
    items: () => this.prefs.playlist.items,
    find: (p) => {
      const f = this.app.vault.getFileByPath(p)
      return f?.extension === 'md' ? f : null
    },
    open: (f, focus, current) => this.openForList(f, focus, current),
    shows: (mv, f) => mv.file === f,
    start: (mv, i) => {
      if (!this.read(mv, 'top', i, true)) return false
      this.prefs.playlist.index = i
      this.listChanged()
      return true
    },
    done: (auto, d) => {
      new Notice(t(d > 0 ? 'listDone' : 'listFirst'))
      if (auto) this.listChanged()
    },
  })
  private readonly listWatchers = new Set<() => void>()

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
      onEnd: (finished) => this.onEnd(finished),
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
      stop: () => this.stopAll(),
      exportMp3: () => this.exportReading(),
      setRate: (r) => void this.setRate(r),
      mark: () => this.mark(),
      locate: () => this.locate(),
      prevChapter: () => this.chapter(-1),
      nextChapter: () => this.chapter(1),
      nextNote: () => void this.stepList(1),
      openList: () => void this.openList(),
      ink: (v) => this.ink(v),
      textOf: (i) => this.narrator.lines[i]?.text ?? '',
    }, (now) => this.narrator.level(now))

    addIcon(ICON_ID, ICON_SVG)
    this.ribbon = this.addRibbonIcon(ICON_ID, t('ribbonRead'), () => {
      if (this.narrator.active || this.player.pending) this.stopAll()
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
    this.imageInteract = new ImageInteractions(this)
    this.imageInteract.attachDocument(this.ribbon.doc)
    this.app.workspace.onLayoutReady(() => {
      this.applyInk()
      this.applyImageInteract()
      this.greet()
    })
    this.registerEvent(this.app.workspace.on('window-open', (w) => {
      this.markBody(w.doc.body)
      this.imageInteract.attachDocument(w.doc)
    }))
    this.addCommand({ id: 'read', name: t('cmdRead'), callback: () => this.readActive('cursor') })
    this.addCommand({ id: 'read-note', name: t('cmdReadAll'), callback: () => this.readActive('top') })
    this.addCommand({ id: 'pause', name: t('cmdPause'), checkCallback: (c) => this.whenReading(c, () => this.togglePause()) })
    this.addCommand({ id: 'stop', name: t('cmdStop'), checkCallback: (c) => {
      // 下一篇还在打开、还没开念时也能停
      if (!this.narrator.active && !this.player.pending) return false
      if (!c) this.stopAll()
      return true
    } })
    this.addCommand({ id: 'previous', name: t('barPrev'), checkCallback: (c) => this.whenReading(c, () => this.narrator.jump(this.narrator.cur - 1)) })
    this.addCommand({ id: 'next', name: t('barNext'), checkCallback: (c) => this.whenReading(c, () => this.narrator.jump(this.narrator.cur + 1)) })
    this.addCommand({ id: 'locate', name: t('barLocate'), checkCallback: (c) => this.whenReading(c, () => this.locate()) })
    this.addCommand({ id: 'mark', name: t('barMark'), checkCallback: (c) => this.whenReading(c, () => {
      if (this.mark()) this.bar.stamp()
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
      this.imageInteract.fillMenu(menu, editor, info)
    }))
    this.setupPlaylist()
    this.addSettingTab(new AloudSettingTab(this.app, this))
  }

  /** 朗读列表：侧边栏那一页、命令、文件列表的右键菜单、库里改名删文件时跟着改（2026-12-19 作者要的） */
  private setupPlaylist(): void {
    const host: PlaylistHost = {
      list: () => this.prefs.playlist,
      playing: () => this.session?.listAt ?? -1,
      playAt: (i) => void this.player.play(i),
      addActive: () => this.addActive(),
      addFolder: (folder) => this.addFolder(folder),
      remove: (i) => this.editList(() => {
        if (this.session?.listAt === i) this.session.listAt = -1
        else if (this.session && this.session.listAt > i) this.session.listAt--
        removeAt(this.prefs.playlist, i)
      }),
      move: (from, to) => this.editList(() => {
        // 正在念的那篇跟着挪：念着列表时 index 就是它，挪完再抄回去
        const s = this.session
        const list = this.prefs.playlist
        if (s && s.listAt >= 0) list.index = s.listAt
        moveItem(list, from, to)
        if (s && s.listAt >= 0) s.listAt = list.index
      }),
      clear: () => this.editList(() => {
        addNotes(this.prefs.playlist, [], 'replace')
        if (this.session) this.session.listAt = -1
      }),
      onChange: (f) => {
        this.listWatchers.add(f)
        return () => this.listWatchers.delete(f)
      },
    }
    this.registerView(PLAYLIST_VIEW, (leaf) => playlistView(leaf, host))
    this.addCommand({ id: 'playlist-open', name: t('cmdListOpen'), callback: () => void this.openList() })
    this.addCommand({ id: 'playlist-add-note', name: t('listAddNote'), callback: () => this.addActive() })
    this.addCommand({ id: 'playlist-add-folder', name: t('listAddFolder'), callback: () => this.addFolder() })
    this.addCommand({ id: 'next-note', name: t('barNextNote'), checkCallback: (c) => this.whenList(c, () => void this.stepList(1)) })
    this.addCommand({ id: 'previous-note', name: t('barPrevNote'), checkCallback: (c) => this.whenList(c, () => void this.stepList(-1)) })
    this.addCommand({ id: 'next-chapter', name: t('barNextChapter'), checkCallback: (c) => this.whenReading(c, () => this.chapter(1)) })
    this.addCommand({ id: 'previous-chapter', name: t('barPrevChapter'), checkCallback: (c) => this.whenReading(c, () => this.chapter(-1)) })
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => this.fileMenu(menu, [file])))
    this.registerEvent(this.app.workspace.on('files-menu', (menu, files) => this.fileMenu(menu, files)))
    this.registerEvent(this.app.vault.on('rename', (file, old) => {
      if (renamePath(this.prefs.playlist, old, file.path)) this.listChanged()
    }))
    this.registerEvent(this.app.vault.on('delete', (file) => {
      const s = this.session
      const playing = s && s.listAt >= 0 ? this.prefs.playlist.items[s.listAt] : null
      if (!deletePath(this.prefs.playlist, file.path)) return
      if (s && s.listAt >= 0) s.listAt = playing ? this.prefs.playlist.items.indexOf(playing) : -1
      this.listChanged()
    }))
  }

  private editList(f: () => void): void {
    f()
    this.listChanged()
  }

  /** 列表变了：存下来，侧边栏那一页重画，播放条上「下一篇」该不该亮跟着变 */
  private listChanged(): void {
    void this.saveSettings()
    for (const f of this.listWatchers) f()
    this.refreshUi()
  }

  private whenList(checking: boolean, f: () => void): boolean {
    if (this.prefs.playlist.items.length === 0) return false
    if (!checking) f()
    return true
  }

  /** 文件列表上右键：一篇或几篇笔记「加入朗读列表」，文件夹「把文件夹加入朗读列表…」 */
  private fileMenu(menu: Menu, files: TAbstractFile[]): void {
    const notes = files.filter((f): f is TFile => f instanceof TFile && f.extension === 'md')
    const item = (title: string, f: () => void) => menu.addItem((m) => m.setTitle(title).setIcon(ICON_ID).setSection('hanxun-aloud').onClick(f))
    if (files.length === 1 && files[0] instanceof TFolder) {
      const folder = files[0]
      item(t('menuListFolder'), () => this.addFolder(folder))
    } else if (notes.length > 0) {
      item(t('menuListAdd'), () => this.addPaths(notes.map((n) => n.path)))
    }
  }

  private addPaths(paths: string[]): void {
    const n = addNotes(this.prefs.playlist, paths, 'append')
    new Notice(t('listAdded', n))
    this.listChanged()
  }

  private addActive(): void {
    const file = this.app.workspace.getActiveFile()
    if (file?.extension !== 'md') {
      new Notice(t('noNote'))
      return
    }
    this.addPaths([file.path])
  }

  private addFolder(folder?: TFolder): void {
    const start = folder?.path ?? this.app.workspace.getActiveFile()?.parent?.path ?? ''
    new AddFolderModal(this.app, this.prefs.playlist, start === '/' ? '' : start, (paths, mode) => {
      if (paths.length === 0) {
        new Notice(t('listFolderEmpty'))
        return
      }
      if (mode === 'replace') {
        addNotes(this.prefs.playlist, paths, 'replace')
        if (this.session) this.session.listAt = -1
        this.listChanged()
        void this.player.play(0)
      } else {
        this.addPaths(paths)
      }
    }).open()
  }

  /** 右边栏打开朗读列表那一页（已经开着就亮出来） */
  private async openList(): Promise<void> {
    const ws = this.app.workspace
    let leaf: WorkspaceLeaf | null = ws.getLeavesOfType(PLAYLIST_VIEW)[0] ?? null
    if (!leaf) {
      leaf = ws.getRightLeaf(false)
      await leaf?.setViewState({ type: PLAYLIST_VIEW, active: true })
    }
    if (leaf) await ws.revealLeaf(leaf)
  }

  /**
   * 念列表时把笔记开在哪：已经开着就在那一页念，不然开在插件自己开的那个标签页里（第一次新开一个），
   * 不换掉用户自己的标签页（念的时候不打扰，作者 2026-11-17）。先来后到、念错笔记的事归 ListPlayer 管
   */
  private async openForList(file: TFile, focus: boolean, current: () => boolean): Promise<MarkdownView | null> {
    const ws = this.app.workspace
    const tabs: Array<{ leaf: WorkspaceLeaf, file: TFile | null }> = []
    ws.iterateAllLeaves((l) => {
      if (l.view instanceof MarkdownView) tabs.push({ leaf: l, file: l.view.file })
    })
    const picked = pickTab(tabs, file, this.listTab)
    const showing = picked !== 'new' && tabs.some((x) => x.leaf === picked && x.file === file)
    const leaf = picked === 'new' ? ws.getLeaf('tab') : picked
    if (!showing) await leaf.openFile(file, { active: false })
    await leaf.loadIfDeferred?.()
    // 开好时已经点了别的篇、按了停，就别把这页亮到前面抢界面
    if (focus && current()) ws.setActiveLeaf(leaf, { focus: false })
    // 只有插件开进去的才记成自己的；用户本来开着的那页（哪怕是用户在插件那页里换过去的）还归用户
    this.listTab = claimTab(this.listTab, leaf, file, !showing)
    return leaf.view instanceof MarkdownView ? leaf.view : null
  }

  /** 列表里的上一篇、下一篇。没在念列表时，从列表上次念到的那篇往前、往后数；找不到的往同一个方向接着找 */
  private async stepList(d: 1 | -1): Promise<void> {
    const at = this.session?.listAt ?? -1
    const from = at >= 0 ? at : this.prefs.playlist.index
    await this.player.play(from + d, d)
  }

  /** 停：正在念的停下，还在打开的下一篇也作废 */
  private stopAll(): void {
    this.player.cancel()
    if (this.narrator.active) this.narrator.stop()
    else this.refreshUi()
  }

  /** 上一章、下一章：章是这篇笔记里最大的两级标题。最后一章再按「下一章」，在列表里就念下一篇 */
  private chapter(d: 1 | -1): void {
    const n = this.narrator
    if (!n.active) return
    if (d < 0) {
      n.jump(previousChapter(n.lines, this.chapters, n.cur))
      return
    }
    const to = nextChapter(n.lines, this.chapters, n.cur)
    if (to !== null && to < n.stopAt) n.jump(to)
    else if ((this.session?.listAt ?? -1) >= 0) void this.stepList(1)
    else new Notice(t('noNextChapter'))
  }

  onunload(): void {
    this.exporting?.abort()
    this.player.cancel()
    for (const body of this.bodies()) {
      for (const f of INK_FORMS) body.removeClass(inkClass(f))
      body.removeClass('hanxun-aloud-no-cm-brush')
    }
    this.imageInteract?.dispose(this.docs())
    this.narrator.stop()
    this.bar.unmount()
    this.preview.reset()
    this.clearMedia()
  }

  /** 存过几回，和最近一回存完没有：重读 data.json 时看这边是不是正好也在改 */
  private saves = 0
  private saving: Promise<void> = Promise.resolve()

  async saveSettings(): Promise<void> {
    this.saves++
    this.saving = this.saveData(this.prefs)
    await this.saving
  }

  /**
   * 同步软件把别的电脑改过的 data.json 换了进来（Obsidian 看到文件变了会叫这里）：照新的来。
   * 不重读的话，这边下次存设置（换语速、列表念到下一篇）会拿自己记着的整份盖掉别的电脑刚改的。
   * 正在念的那句接着念；念着列表的，按路径在新列表里认出这一篇，念完接新列表里它的下一篇
   */
  async onExternalSettingsChange(): Promise<void> {
    const saves = this.saves
    await this.saving.catch(() => undefined)
    let raw: unknown
    try {
      raw = await this.loadData()
    } catch (e) {
      // 同步到一半读不出来：手里的照旧，写完整了 Obsidian 还会再叫一次
      console.warn('[hanxun-aloud] data.json', e)
      return
    }
    // 空的也当没写完；读的这一会儿这边又存过，盘上已经是这边刚写的那份了
    if (!raw || typeof raw !== 'object' || saves !== this.saves) return
    const s = this.session
    const list = this.prefs.playlist
    const playing = s && s.listAt >= 0 ? list.items[s.listAt] : null
    const { rate, voiceZh, voiceEn, inkForm } = this.prefs
    adoptSettings(this.prefs, readSettings(raw))
    if (s && playing !== null) s.listAt = list.items.indexOf(playing)
    if (this.prefs.rate !== rate || this.prefs.voiceZh !== voiceZh || this.prefs.voiceEn !== voiceEn) this.narrator.refresh()
    if (this.prefs.inkForm !== inkForm) this.applyInk()
    this.applyImageInteract()
    for (const f of this.listWatchers) f()
    this.refreshUi()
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

  /** 图片交互设置改了（设置页、外部同步）：即时更新所有窗口的 body 类与灯箱观察器 */
  applyImageInteract(): void {
    this.imageInteract?.apply(this.docs())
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

  /** 主窗口和每个拖出去的独立窗口的 document */
  private docs(): Set<Document> {
    const out = new Set<Document>([this.ribbon.doc])
    this.app.workspace.iterateAllLeaves((leaf) => {
      const doc = (leaf.view as { containerEl?: HTMLElement } | undefined)?.containerEl?.doc
      if (doc) out.add(doc)
    })
    return out
  }

  /** 主窗口和每个拖出去的独立窗口的 body（侧边栏的印在主窗口里） */
  private bodies(): Set<HTMLElement> {
    const out = new Set<HTMLElement>()
    for (const doc of this.docs()) out.add(doc.body)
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
    if (this.narrator.active || this.player.pending) item(t('cmdStop'), () => this.stopAll())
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

  /** 念这一页；没有能念的给 false（列表里跳过空笔记时 quiet，不一篇篇弹提示） */
  private read(mv: MarkdownView, where: 'top' | 'cursor', listAt = -1, quiet = false): boolean {
    const picked = this.pick(mv, where)
    if (!picked) {
      if (!quiet) new Notice(t('nothing'))
      return false
    }
    // 念了别的（或列表里的这篇），还在路上的切篇都作废
    this.player.cancel()
    this.endSession()
    // Obsidian 的编辑器底下是 CodeMirror 6，公开的类型里没写，各家插件都这样取
    const cm = (mv.editor as unknown as { cm?: EditorView }).cm ?? null
    const src = mv.editor.getValue()
    this.session = { mv, file: mv.file, cm, src, listAt }
    this.chapters = chapterStarts(src)
    if (cm) beginTracking(cm)
    this.marked.clear()
    this.bar.mount(mv.contentEl)
    this.narrator.start(picked.lines, picked.from, picked.to)
    this.setMedia()
    this.refreshUi()
    return true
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
      if (s.cm) {
        keepTracking(s.cm, s.src)
        showSpeaking(s.cm, line.start, line.end)
      }
    }
  }

  /** 念完了、停了、出错了。从列表念的、而且是自己念完的（不是按了停），接着念下一篇 */
  private onEnd(finished = false): void {
    const at = this.session?.listAt ?? -1
    this.endSession()
    this.refreshUi()
    for (const f of this.listWatchers) f()
    // 按了停、出错了：还在打开的下一篇也别念了
    if (!finished) this.player.cancel()
    else if (at >= 0) void this.player.play(at + 1, 1, true)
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
      const at = this.session?.listAt ?? -1
      const items = this.prefs.playlist.items.length
      this.bar.update({
        cur: n.cur, first: n.first, end: n.stopAt, paused: n.paused, system: n.system, rate: this.prefs.rate, title: this.session?.file?.basename ?? '',
        chapters: this.chapters.length > 0, list: at >= 0 ? { at, n: items } : null,
      })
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
    ms.setActionHandler('stop', () => this.stopAll())
    // 念列表时键盘上的上一首、下一首是上一篇、下一篇（像听歌），不然是上一句、下一句
    const listed = (this.session?.listAt ?? -1) >= 0
    ms.setActionHandler('previoustrack', () => (listed ? void this.stepList(-1) : this.narrator.jump(this.narrator.cur - 1)))
    ms.setActionHandler('nexttrack', () => (listed ? void this.stepList(1) : this.narrator.jump(this.narrator.cur + 1)))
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
    if (s.cm) keepTracking(s.cm, s.src)
    if (s.mv.getMode() === 'preview') {
      if (!this.preview.scrollTo()) {
        // 那一段还没渲染出来：先让 Obsidian 滚到那一行，渲染出来再标、再滚到中间
        s.mv.previewMode.applyScroll(s.mv.editor.offsetToPos(s.cm ? mapRange(s.cm, line.start, line.end)[0] : line.start).line)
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

  /**
   * 「记」：正在念的这句和前一句标成 ==高亮==，响一声埙音。同一句记过不再记；标不了的（格式会坏、跨行）跳过。
   * 正在念的这句没记上就说一声、给 false，别响一声让人以为记下了
   */
  private mark(): boolean {
    const n = this.narrator
    const s = this.session
    if (n.active && s?.cm && s.mv.file === s.file) {
      const cm = s.cm
      keepTracking(cm, s.src)
      const text = cm.state.doc.toString()
      const spans: Array<[number, number]> = []
      let before = false
      for (const i of [n.cur - 1, n.cur]) {
        const line = n.lines[i]
        if (!line || i < n.first || this.marked.has(i)) continue
        const r = markRange(text, ...mapRange(cm, line.start, line.end))
        if (!r) continue
        if (spans.length === 0) before = this.marked.has(i - 1)
        spans.push(r)
        this.marked.add(i)
      }
      if (spans.length > 0) cm.dispatch({ changes: markChanges(text, spans, before) })
    }
    if (!this.marked.has(n.cur)) {
      new Notice(t('markFailed'))
      return false
    }
    xun()
    return true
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
    let skipped = 0
    try {
      // 文件夹先建好：建不成（名字里有不能用的字）马上说，别等念了十几分钟才白念
      const folder = await this.mp3Dir(file)
      const mp3 = await makeMp3(parts, {
        synth: (tx, v, r) => this.edge.synth(tx, v, r, signal),
        rate: this.prefs.rate,
        onProgress: (d, n) => text.setText(t('mp3Progress', d, n)),
        onSkipped: (n) => { skipped = n },
        signal,
      })
      const name = `${file.basename}${selection ? ` - ${snippet(lines)}` : ''}.mp3`
      const path = await this.mp3Path(folder, name, file)
      if (signal.aborted) throw new Cancelled()
      stop.disabled = true
      const saved = await this.app.vault.createBinary(path, mp3.slice().buffer)
      progress.hide()
      this.announceSaved(saved, file, insert, skipped)
    } catch (e) {
      progress.hide()
      if (e instanceof Cancelled) new Notice(t('mp3Cancelled'))
      else new Notice(t('mp3Failed', e instanceof Error ? e.message : String(e)), 8000)
    } finally {
      this.exporting = null
    }
  }

  /** 存到哪个文件夹：设置里填了就是它（没有就建，大小写不同的算同一个），没填给 null，照 Obsidian 的附件设置 */
  private async mp3Dir(file: TFile): Promise<string | null> {
    const folder = mp3Folder(this.prefs.mp3Folder, file.path)
    if (folder === null || folder === '') return folder
    const { vault } = this.app
    const have = vault.getFolderByPath(folder) ?? vault.getAllFolders(false).find((f) => f.path.toLowerCase() === folder.toLowerCase())
    if (have) return have.path
    await vault.createFolder(folder)
    return folder
  }

  private async mp3Path(folder: string | null, name: string, file: TFile): Promise<string> {
    if (folder === null) return this.app.fileManager.getAvailablePathForAttachment(name, file.path)
    const at = folder === '' ? this.app.vault.getRoot() : this.app.vault.getFolderByPath(folder)
    return freeName(folder, name, takenIn(at?.children.map((c) => c.name) ?? []))
  }

  /** 存好了：告诉一声，给两个按钮，插入到笔记（选中那段所在行的后面，没选就光标那行后面）、打开听 */
  private announceSaved(saved: TFile, from: TFile, insert: ExportInsertion | null, skipped: number): void {
    const frag = createFragment()
    frag.createSpan({ text: t('mp3Done', saved.name) + (skipped > 0 ? t('mp3Skipped', skipped) : '') + (this.prefs.rate > 2 ? t('mp3Fast') : '') })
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
