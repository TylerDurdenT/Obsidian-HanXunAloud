// SPDX-License-Identifier: AGPL-3.0-or-later
// Obsidian 1.13+ 图片交互增强：单击/光标展开 Markdown 链接、全屏灯箱触发控制、禁用缩放、
// 右键复制图片网址/原链接/Markdown、给原生灯箱补动作按钮、修复嵌入视频点击穿透。
// 默认全部关闭，不碰没有开启它的用户；同时覆盖主窗口和拖出的独立窗口。
import { EditorView } from '@codemirror/view'
import { MarkdownView, Notice, parseLinktext, setIcon, TFile } from 'obsidian'
import type { Editor, MarkdownFileInfo, Menu } from 'obsidian'
import { t } from '../i18n'
import type HanXunAloud from '../main'
import { ICON_ID } from '../ui/icon'
import {
  activeInteract, decideClick, decideDblClick, imageLinkAt, INTERACT_BODY_CLASSES,
  interactBodyClasses, isDrag, matchImageBySrc, shouldBlockKey,
} from './interact-logic'
import type { ClickInfo, ImageInteractOptions, ImageLinkInfo, PointerStart } from './interact-logic'

type NoteEditor = MarkdownView | MarkdownFileInfo

const LIVE_EDITOR_CONTENT = '.markdown-source-view.mod-cm6.is-live-preview .cm-content'
const LIVE_LINE = '.markdown-source-view.mod-cm6.is-live-preview .cm-line'
const EMBED_SELECTOR = '.image-embed'
const EDIT_ACTION_SELECTOR = '.embed-actions .edit-block-button'
const ZOOM_ACTION_SELECTOR = '.image-embed .embed-actions .embed-action:not(.edit-block-button)'
const RESIZE_CORNER_SELECTOR = '.image-resize-corner'
const LIGHTBOX_BAR_CLS = 'hanxun-aloud-lightbox-bar'
const ESCAPE_COOLDOWN_MS = 350

function asElement(target: EventTarget | null): Element | null {
  return target && typeof (target as Element).closest === 'function' ? target as Element : null
}

function closestEl(el: Element | null, selector: string): HTMLElement | null {
  return el?.closest(selector) as HTMLElement | null
}

export class ImageInteractions {
  private readonly docs = new WeakSet<Document>()
  private readonly observers = new Map<Document, MutationObserver>()
  private pointerStart: PointerStart | null = null
  private allowNextLightboxClick = false
  private lastEscapeAt = 0
  private lastEscapedEmbed: WeakRef<HTMLElement> | null = null
  private lastContextHints: string[] = []
  private lastContextAt = 0

  constructor(private readonly plugin: HanXunAloud) {
    // 键盘方向键/退格移到图片上时自动展开源码（避免碰鼠标拖拽，且放行 Escape 退出）
    plugin.registerEditorExtension(EditorView.updateListener.of((update) => {
      if (!update.selectionSet || !this.opts().revealOnCursor) return
      if (update.transactions.some((tr) => tr.isUserEvent('select.pointer'))) return
      const win = update.view.dom.ownerDocument.defaultView
      if (!win) return
      win.requestAnimationFrame(() => {
        if (!this.opts().revealOnCursor) return
        if (performance.now() - this.lastEscapeAt < ESCAPE_COOLDOWN_MS) return
        const selected = update.view.contentDOM.querySelector<HTMLElement>('.image-embed.is-selected')
        if (!selected) {
          this.lastEscapedEmbed = null
          return
        }
        if (this.lastEscapedEmbed?.deref() === selected) return
        this.reveal(selected)
      })
    }))
  }

  private opts(): ImageInteractOptions {
    return activeInteract(this.plugin.prefs.imageTools, this.plugin.prefs.imageInteract)
  }

  /** 单击、双击、按下要不要管：都没开时进门就走，不查 DOM（不卡比功能多要紧） */
  private wantsPointer(o: ImageInteractOptions): boolean {
    return o.revealOnClick || o.lightbox !== 'default' || o.blockResize
  }

  attachDocument(doc: Document): void {
    if (this.docs.has(doc)) return
    this.docs.add(doc)
    this.plugin.registerDomEvent(doc, 'pointerdown', (e) => this.onPointerDown(e), { capture: true })
    this.plugin.registerDomEvent(doc, 'click', (e) => this.onClick(e), { capture: true })
    this.plugin.registerDomEvent(doc, 'dblclick', (e) => this.onDblClick(e), { capture: true })
    this.plugin.registerDomEvent(doc, 'keydown', (e) => this.onKeyDown(e), { capture: true })
    this.plugin.registerDomEvent(doc, 'contextmenu', (e) => this.onContextMenu(e), { capture: true })
    this.applyToDoc(doc)
  }

  apply(docs: Iterable<Document>): void {
    for (const doc of docs) {
      this.attachDocument(doc)
      this.applyToDoc(doc)
    }
  }

  dispose(docs: Iterable<Document>): void {
    for (const doc of docs) {
      for (const cls of INTERACT_BODY_CLASSES) doc.body.removeClass(cls)
      this.stopLightboxObserver(doc)
      this.removeLightboxBars(doc)
    }
    this.observers.clear()
    this.pointerStart = null
  }

  private applyToDoc(doc: Document): void {
    const o = this.opts()
    const active = new Set(interactBodyClasses(o))
    for (const cls of INTERACT_BODY_CLASSES) doc.body.toggleClass(cls, active.has(cls))
    if (o.lightboxActions && o.lightbox !== 'disabled') this.startLightboxObserver(doc)
    else {
      this.stopLightboxObserver(doc)
      this.removeLightboxBars(doc)
    }
  }

  private stop(e: Event): void {
    e.preventDefault()
    e.stopPropagation()
    e.stopImmediatePropagation()
  }

  private onPointerDown(e: PointerEvent): void {
    const o = this.opts()
    if (!this.wantsPointer(o)) return
    const target = asElement(e.target)
    if (target && o.blockResize && target.closest(RESIZE_CORNER_SELECTOR)) {
      this.stop(e)
      return
    }
    if (e.isPrimary && e.button === 0) {
      this.pointerStart = { pointerType: e.pointerType || 'mouse', x: e.clientX, y: e.clientY }
    } else {
      this.pointerStart = null
    }
  }

  private onContextMenu(e: MouseEvent): void {
    if (!this.opts().imageLinkMenu) return
    const target = asElement(e.target)
    const embed = closestEl(target, EMBED_SELECTOR)
    const img = target?.closest('img') ?? embed?.querySelector('img') ?? null
    const hints: string[] = []
    const embedSrc = embed?.getAttribute('src')
    const imgSrc = img?.getAttribute('src')
    if (embedSrc) hints.push(embedSrc)
    if (imgSrc) hints.push(imgSrc)
    this.lastContextHints = hints
    this.lastContextAt = hints.length > 0 ? performance.now() : 0
  }

  private onClick(e: MouseEvent): void {
    if (this.allowNextLightboxClick) {
      this.allowNextLightboxClick = false
      return
    }
    const o = this.opts()
    if (!this.wantsPointer(o)) return
    const target = asElement(e.target)
    const start = this.pointerStart
    this.pointerStart = null
    if (!target || isDrag(start, e.clientX, e.clientY)) return

    const embed = closestEl(target, EMBED_SELECTOR)
    const editBtn = target.closest(EDIT_ACTION_SELECTOR)
    const inLine = !!embed && !!embed.closest(LIVE_LINE)
    const img = target.closest('img')
    const inLightbox = !!target.closest('.lightbox')
    const info: ClickInfo = {
      button: e.button,
      altKey: e.altKey,
      otherModifier: e.ctrlKey || e.metaKey || e.shiftKey,
      defaultPrevented: e.defaultPrevented,
      inLivePreviewLineImage: inLine,
      selectedImage: inLine && !!embed && embed.classList.contains('is-selected'),
      zoomAction: !!target.closest(ZOOM_ACTION_SELECTOR),
      editAction: !!embed && !!editBtn && embed.contains(editBtn),
      readingPreviewImage: !!img && !inLightbox && !!img.closest('.markdown-preview-view'),
      resizeCorner: !!target.closest(RESIZE_CORNER_SELECTOR),
    }
    const action = decideClick(o, info)
    if (action === 'pass') return
    this.stop(e)
    if (action === 'reveal') {
      this.lastEscapedEmbed = null
      this.reveal(embed)
    } else if (action === 'lightbox') {
      this.openLightbox(embed, img)
    }
  }

  private onDblClick(e: MouseEvent): void {
    const o = this.opts()
    if (!this.wantsPointer(o)) return
    const target = asElement(e.target)
    if (!target || target.closest('.lightbox')) return
    const embed = closestEl(target, EMBED_SELECTOR)
    const img = target.closest('img')
    const inLine = !!embed && (!!embed.closest(LIVE_LINE) || !!embed.closest('.cm-image-reveal-tooltip'))
    const action = decideDblClick(o, {
      button: e.button,
      modifier: e.ctrlKey || e.metaKey || e.altKey || e.shiftKey,
      inLivePreviewLineImage: inLine,
      readingPreviewImage: !!img && !!img.closest('.markdown-preview-view'),
      resizeCorner: !!target.closest(RESIZE_CORNER_SELECTOR),
      editAction: !!target.closest(EDIT_ACTION_SELECTOR),
    })
    if (action === 'pass') return
    this.stop(e)
    if (action === 'lightbox') this.openLightbox(embed, img)
  }

  private onKeyDown(e: KeyboardEvent): void {
    // 每敲一个字都走这里：没开相关的几项就什么都不做，不在整篇里查选中的图片
    const o = this.opts()
    if (e.isComposing || !(o.revealOnCursor || o.blockResize || o.lightbox !== 'default')) return
    const target = asElement(e.target)
    if (!target) return
    const content = target.closest(LIVE_EDITOR_CONTENT)
    if (!content) return
    if (e.key === 'Escape') {
      this.lastEscapeAt = performance.now()
      const selected = content.querySelector<HTMLElement>('.image-embed.is-selected')
      if (selected) this.lastEscapedEmbed = new WeakRef(selected)
      return
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      this.lastEscapedEmbed = null
    }
    const blocked = shouldBlockKey(o, {
      key: e.key,
      code: e.code,
      modifier: e.ctrlKey || e.metaKey || e.altKey || e.shiftKey,
      imageSelected: !!content.querySelector('.image-embed.is-selected'),
    })
    if (blocked) this.stop(e)
  }

  private reveal(embed: HTMLElement | null): void {
    const btn = embed?.querySelector<HTMLElement>(EDIT_ACTION_SELECTOR)
    btn?.click()
  }

  /** 在 double-click / Alt+单击 模式下主动触发 Obsidian 原生全屏灯箱 */
  private openLightbox(embed: HTMLElement | null, img: HTMLImageElement | null): void {
    const zoom = embed?.querySelector<HTMLElement>(ZOOM_ACTION_SELECTOR)
    const target = zoom ?? img
    if (!target) return
    this.allowNextLightboxClick = true
    try {
      target.click()
    } finally {
      this.allowNextLightboxClick = false
    }
  }

  // ---- 右键菜单：复制图片网址、原网页链接、Markdown 源码、在浏览器打开 ----

  fillMenu(menu: Menu, editor: Editor, info: NoteEditor): void {
    if (!this.opts().imageLinkMenu || info.file?.extension !== 'md') return
    const text = editor.getValue()
    const offset = editor.posToOffset(editor.getCursor('from'))
    let link = imageLinkAt(text, offset)
    if (!link && performance.now() - this.lastContextAt < 800 && this.lastContextHints.length > 0) {
      link = matchImageBySrc(text, this.lastContextHints)
    }
    if (!link) return
    const webUrl = link.remoteUrl ?? link.keptUrl
    const add = (title: string, icon: string, action: () => void) =>
      menu.addItem((entry) => entry.setTitle(title).setIcon(icon).setSection('hanxun-aloud').onClick(action))

    if (link.remoteUrl) {
      add(t('menuCopyImageUrl'), 'link', () => void this.copyText(link.remoteUrl!, t('copiedImageUrl')))
      add(t('menuOpenImageUrl'), 'external-link', () => this.openExternal(link.remoteUrl!))
    } else if (link.keptUrl) {
      add(t('menuCopyKeptImageUrl'), 'link', () => void this.copyText(link.keptUrl!, t('copiedImageUrl')))
      add(t('menuOpenImageUrl'), 'external-link', () => this.openExternal(link.keptUrl!))
    }
    add(t('menuCopyImageMarkdown'), ICON_ID, () => {
      const full = link.keptUrl ? `${link.markdown}<!-- ${link.keptUrl} -->` : link.markdown
      void this.copyText(full, t('copiedImageMarkdown'))
    })
    if (!webUrl) {
      const file = this.resolveVaultImage(info.file, link.ref.url)
      if (file) add(t('menuRevealImageFile'), 'folder-open', () => this.revealInSystem(file))
    }
  }

  // ---- 原生全屏灯箱动作栏：复制图片、复制链接、定位文件/打开原图 ----

  private startLightboxObserver(doc: Document): void {
    if (this.observers.has(doc)) return
    const observer = new MutationObserver(() => this.syncLightboxBars(doc))
    observer.observe(doc.body, { childList: true })
    this.observers.set(doc, observer)
    this.syncLightboxBars(doc)
  }

  private stopLightboxObserver(doc: Document): void {
    const observer = this.observers.get(doc)
    if (!observer) return
    observer.disconnect()
    this.observers.delete(doc)
  }

  private removeLightboxBars(doc: Document): void {
    for (const bar of Array.from(doc.querySelectorAll(`.${LIGHTBOX_BAR_CLS}`))) bar.remove()
  }

  private syncLightboxBars(doc: Document): void {
    for (const box of Array.from(doc.querySelectorAll('.lightbox'))) {
      if (box.querySelector(`.${LIGHTBOX_BAR_CLS}`)) continue
      this.mountLightboxBar(box as HTMLElement)
    }
  }

  private mountLightboxBar(box: HTMLElement): void {
    const bar = box.createDiv({ cls: LIGHTBOX_BAR_CLS })
    const btn = (icon: string, label: string, onClick: () => void) => {
      const el = bar.createEl('button', {
        cls: 'clickable-icon hanxun-aloud-lightbox-btn',
        attr: { type: 'button', 'aria-label': label, title: label },
      })
      setIcon(el, icon)
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        onClick()
      })
      return el
    }

    btn('copy', t('lightboxCopyImage'), () => {
      const img = box.querySelector('img')
      if (img) void this.copyRenderedImage(img)
    })

    btn('link', t('lightboxCopyLink'), () => {
      const img = box.querySelector('img')
      if (!img) return
      const resolved = this.resolveLightboxLink(img)
      const target = resolved?.remoteUrl ?? resolved?.keptUrl ?? resolved?.markdown ?? img.getAttribute('src') ?? ''
      if (target) void this.copyText(target, t('copiedImageUrl'))
    })

    btn('folder-open', t('lightboxOpenOrigin'), () => {
      const img = box.querySelector('img')
      if (!img) return
      const resolved = this.resolveLightboxLink(img)
      const web = resolved?.remoteUrl ?? resolved?.keptUrl ??
        (/^https?:\/\//i.test(img.getAttribute('src') ?? '') ? img.getAttribute('src') : null)
      const mv = this.plugin.app.workspace.getActiveViewOfType(MarkdownView)
      const file = mv?.file && resolved ? this.resolveVaultImage(mv.file, resolved.ref.url) : null
      if (file) {
        this.revealInSystem(file)
      } else if (web) {
        this.openExternal(web)
      } else {
        new Notice(t('lightboxNoOrigin'))
      }
    })
  }

  private resolveLightboxLink(img: HTMLImageElement): ImageLinkInfo | null {
    const mv = this.plugin.app.workspace.getActiveViewOfType(MarkdownView)
    if (!mv?.file) return null
    const src = img.getAttribute('src') ?? ''
    const alt = img.getAttribute('alt') ?? ''
    return matchImageBySrc(mv.editor.getValue(), [src, alt])
  }

  private resolveVaultImage(note: TFile, rawUrl: string): TFile | null {
    const { path } = parseLinktext(rawUrl.split('|')[0])
    let decoded = path
    try { decoded = decodeURIComponent(path) } catch { /* keep raw */ }
    const cache = this.plugin.app.metadataCache
    return cache.getFirstLinkpathDest(path, note.path) ?? cache.getFirstLinkpathDest(decoded, note.path)
  }

  private revealInSystem(file: TFile): void {
    const app = this.plugin.app as unknown as { showInFolder?: (path: string) => void }
    if (typeof app.showInFolder === 'function') {
      app.showInFolder(file.path)
      return
    }
    void this.copyText(file.path, t('copiedImagePath'))
  }

  private openExternal(url: string): void {
    if (!/^https?:\/\//i.test(url)) return
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  private async copyText(text: string, notice: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text)
      new Notice(notice)
    } catch (e) {
      console.warn('[hanxun-aloud] clipboard text', e)
      new Notice(t('copyFailed'))
    }
  }

  private async copyRenderedImage(img: HTMLImageElement): Promise<void> {
    try {
      const doc = img.ownerDocument
      const canvas = doc.createElement('canvas')
      const w = img.naturalWidth || img.width
      const h = img.naturalHeight || img.height
      if (!w || !h) throw new Error('Image not loaded')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('No 2d context')
      ctx.drawImage(img, 0, 0)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('Canvas export failed')
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      new Notice(t('copiedImage'))
    } catch (e) {
      console.warn('[hanxun-aloud] clipboard image', e)
      new Notice(t('copyFailed'))
    }
  }
}
