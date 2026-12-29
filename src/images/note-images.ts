// SPDX-License-Identifier: AGPL-3.0-or-later
import { EditorView } from '@codemirror/view'
import { htmlToMarkdown, Notice, parseLinktext, requestUrl, TFile } from 'obsidian'
import type { Editor, MarkdownFileInfo, MarkdownView, Menu } from 'obsidian'
import { t } from '../i18n'
import type HanXunAloud from '../main'
import { ICON_ID } from '../ui/icon'
import { excludedImageNote } from './preferences'
import type { ImageOptions } from './preferences'
import { imageSource, mediaExtension, mediaKind, imageFolder, imageReferences, ImageStorage, markdownImageUrl, parentPath, remoteImages, remoteImageUrl, replaceImageUrl, sniffImage } from './storage'
import type { ImageReference } from './storage'
import { mediaTitle, urlFileName } from './title'

type NoteEditor = MarkdownView | MarkdownFileInfo

interface Range {
  from: number
  to: number
  endBias?: -1
}

type NoteImage = Pick<ImageReference, 'url' | 'alt' | 'start' | 'end'>

interface Edit extends Range {
  text: string
}

export class NoteImages {
  private readonly storage: ImageStorage
  private readonly anchors = new WeakMap<EditorView, Set<Range>>()
  private readonly pastes = new WeakMap<Editor, Promise<void>>()
  private readonly localizing = new WeakSet<TFile>()

  constructor(private readonly plugin: HanXunAloud) {
    const { app } = plugin
    this.storage = new ImageStorage(app.vault)
    plugin.registerEditorExtension(EditorView.updateListener.of((update) => {
      if (!update.docChanged) return
      for (const range of this.anchors.get(update.view) ?? []) {
        range.from = update.changes.mapPos(range.from, 1)
        range.to = update.changes.mapPos(range.to, range.endBias ?? 1)
      }
    }))
    plugin.registerEvent(app.workspace.on('editor-paste', (event, editor, info) => {
      this.capture(event, event.clipboardData, editor, info)
    }))
    plugin.registerEvent(app.workspace.on('editor-drop', (event, editor, info) => {
      this.capture(event, event.dataTransfer, editor, info, { x: event.clientX, y: event.clientY })
    }))
    plugin.registerEvent(app.vault.on('rename', (file, previous) => {
      const { imageTools, imagesEnabled, imageOptions } = this.plugin.prefs
      if (imageTools && file instanceof TFile && file.extension === 'md' && imageOptions.followNote && (imagesEnabled || imageOptions.audio || imageOptions.video || imageOptions.localizeOnPaste)) {
        void this.followNote(file, previous)
      }
    }))
  }

  private capture(event: Event, transfer: DataTransfer | null, editor: Editor, info: NoteEditor, point?: { x: number; y: number }): void {
    const note = info.file
    const { imageTools, imagesEnabled, imageOptions } = this.plugin.prefs
    if (!imageTools || event.defaultPrevented || (!imagesEnabled && !imageOptions.audio && !imageOptions.video && !imageOptions.localizeOnPaste) || note?.extension !== 'md' || !transfer ||
      excludedImageNote(imageOptions.excludedFolders, note.path)) return
    // files 和 items 只能在粘贴或拖放事件处理期间读。之后 Obsidian 不再替我们写默认附件目录。
    const files = Array.from(transfer.files)
    if (!files.length) {
      for (const item of Array.from(transfer.items)) {
        const file = item.kind === 'file' ? item.getAsFile() : null
        if (file) files.push(file)
      }
    }
    const images = files.flatMap((file) => {
      if (!imagesEnabled && !mediaKind(file.type, file.name)) return []
      const ext = mediaExtension(file.type, file.name, imageOptions)
      return ext ? [{ file, ext }] : []
    })
    const plain = transfer.getData('text/plain')
    const html = transfer.getData('text/html')
    if (!point && files.length && hasClipboardText(plain, html)) return
    // 网页里「复制图片」给的文件名一律是 image.png，图注和真名在一起给的 HTML 里
    let source = ''
    let caption = ''
    if (images.length === 1 && /<img\b/i.test(html)) {
      const tags = new DOMParser().parseFromString(html, 'text/html').querySelectorAll('img[src]')
      if (tags.length === 1) {
        source = tags[0].getAttribute('src') ?? ''
        caption = mediaTitle(tags[0].getAttribute('alt') ?? '') || mediaTitle(urlFileName(source))
      }
    }
    const binary = images.length > 0 && images.length === files.length
    let text = ''
    if (!files.length && imageOptions.localizeOnPaste) {
      try { text = (html ? pastedMarkdown(html, imageOptions) : plain).replace(/\r\n?/g, '\n') } catch { return }
    }
    const remotes = text ? remoteImages(text).filter(({ url }) => this.enabled(url)) : []
    if (!binary && !remotes.length) return

    event.preventDefault()
    const cm = (editor as Editor & { cm?: EditorView }).cm
    const drop = point ? cm?.posAtCoords(point) ?? null : null
    const range = {
      from: drop ?? editor.posToOffset(editor.getCursor('from')),
      to: drop ?? editor.posToOffset(editor.getCursor('to')),
    }
    if (!binary) {
      this.pasteWebText(editor, info, note, cm, range, text, remotes)
      return
    }
    const selected = editor.getRange(editor.offsetToPos(range.from), editor.offsetToPos(range.to))
    const snapshot = cm ? null : editor.getValue()
    const anchors = cm ? this.anchors.get(cm) ?? new Set<Range>() : null
    if (cm && anchors) {
      anchors.add(range)
      this.anchors.set(cm, anchors)
    }

    const current = this.pastes.get(editor) ?? Promise.resolve()
    const job = current.then(async () => {
      const folder = await this.destination(note)
      const saved: TFile[] = []
      let failed = 0
      for (const image of images) {
        try {
          const bytes = await image.file.arrayBuffer()
          saved.push(await this.save(note, folder, image.file.name, image.ext, bytes, false, caption))
        } catch (error) {
          failed++
          console.warn('[hanxun-aloud] image paste', error)
        }
      }
      const insert = saved.map((file) => this.embed(note, file) + imageSource(source, file.extension, imageOptions.keepImageSource)).join('\n')
      if (insert) {
        if (info.file !== note || (snapshot !== null && snapshot !== editor.getValue())) {
          new Notice(t('imagesSavedWithoutLink', folder || '/'))
        } else {
          const end = editor.offsetToPos(range.to)
          const start = editor.offsetToPos(range.from)
          const from = editor.getRange(start, end) === selected ? start : end
          editor.replaceRange(insert, from, end)
        }
      }
      if (failed) new Notice(t('imagesFailed', failed))
    }).catch((error: unknown) => {
      console.warn('[hanxun-aloud] image paste', error)
      new Notice(t('imagesFailed', images.length))
    }).finally(() => {
      anchors?.delete(range)
      if (this.pastes.get(editor) === job) this.pastes.delete(editor)
    })
    this.pastes.set(editor, job)
  }

  private pasteWebText(
    editor: Editor, info: NoteEditor, note: TFile, cm: EditorView | undefined,
    range: Range, text: string, remotes: NoteImage[],
  ): void {
    // 先把剪贴板原文交还给编辑器，下载失败或等待时仍可继续写。
    editor.replaceRange(text, editor.offsetToPos(range.from), editor.offsetToPos(range.to))
    range.to = range.from + text.length
    range.endBias = -1
    const anchors = cm ? this.anchors.get(cm) ?? new Set<Range>() : null
    if (cm && anchors) {
      anchors.add(range)
      this.anchors.set(cm, anchors)
    }
    const snapshot = cm ? null : editor.getValue()
    void this.localizePastedText(editor, info, note, range, text, remotes, snapshot).finally(() => anchors?.delete(range))
  }

  private async localizePastedText(
    editor: Editor, info: NoteEditor, note: TFile, range: Range, text: string, remotes: NoteImage[], snapshot: string | null,
  ): Promise<void> {
    let failed = 0
    const edits: Edit[] = []
    try {
      const folder = await this.destination(note)
      for (const remote of remotes) {
        try {
          const image = await this.saveRemote(note, folder, remote.url, remote.alt)
          edits.push(this.remoteEdit(note, image, remote, text))
        } catch (error) {
          failed++
          console.warn('[hanxun-aloud] localize pasted image', error)
        }
      }
      if (edits.length) {
        const current = editor.getValue()
        if (info.file !== note || (snapshot !== null && snapshot !== current) || current.slice(range.from, range.to) !== text) {
          new Notice(t('imagesSavedWithoutLink', folder || '/'))
        } else {
          this.applyEdits(editor, edits, range.from)
        }
      }
    } catch (error) {
      failed = remotes.length
      console.warn('[hanxun-aloud] localize pasted images', error)
    }
    if (failed) new Notice(t('imagesFailed', failed))
  }

  private applyEdits(editor: Editor, edits: Edit[], offset = 0): void {
    editor.transaction({ changes: edits.sort((a, b) => a.from - b.from).map((edit) => ({
      from: editor.offsetToPos(offset + edit.from), to: editor.offsetToPos(offset + edit.to), text: edit.text,
    })) })
  }

  fillMenu(menu: Menu, editor: Editor, info: NoteEditor): void {
    const { imageTools, imageOptions } = this.plugin.prefs
    if (!imageTools || info.file?.extension !== 'md' || !imageOptions.contextMenu) return
    const item = (title: string, action: () => void) => menu.addItem((entry) =>
      entry.setTitle(title).setIcon(ICON_ID).setSection('hanxun-aloud').onClick(action))
    const start = editor.posToOffset(editor.getCursor('from'))
    const end = editor.posToOffset(editor.getCursor('to'))
    if (start !== end) {
      item(t('menuLocalizeSelectionImages'), () => void this.localize(editor, info, { from: start, to: end }))
    } else if (this.imageAtCursor(editor, info.file, start)) {
      item(t('menuLocalizeOneImage'), () => void this.localize(editor, info, { from: start, to: start }))
    }
    item(t('cmdLocalizeImages'), () => void this.localize(editor, info))
  }

  private imageAtCursor(editor: Editor, note: TFile, offset: number): boolean {
    return this.noteImages(editor.getValue(), note).some((image) =>
      image.start <= offset && offset <= image.end && (remoteImageUrl(image.url) || this.resolveImage(note, image.url)))
  }

  private noteImages(text: string, note: TFile): NoteImage[] {
    const images: NoteImage[] = imageReferences(text)
    // 引用式 Markdown 等由 Obsidian 解析的格式仍可用，但必须核对缓存和当前正文。
    const starts = new Set(images.map((image) => image.start))
    const cache = this.plugin.app.metadataCache.getFileCache(note)
    for (const embed of cache?.embeds ?? []) {
      const start = embed.position.start.offset
      const end = embed.position.end.offset
      if (text.slice(start, end) === embed.original && !starts.has(start)) {
        images.push({ url: embed.link, alt: embed.displayText ?? '', start, end })
      }
    }
    return images.filter(({ url }) => this.enabled(url))
  }

  private enabled(url: string): boolean {
    const kind = mediaKind(/^data:/i.test(url) ? url.slice(5, url.indexOf(',')) : '', url)
    return !kind || this.plugin.prefs.imageOptions[kind]
  }

  private resolveImage(note: TFile, url: string): { file: TFile; ext: string } | null {
    const { path } = parseLinktext(url)
    let decoded = path
    try { decoded = decodeURIComponent(path) } catch { /* Wikilink 可以含原样的百分号 */ }
    const cache = this.plugin.app.metadataCache
    const file = cache.getFirstLinkpathDest(path, note.path) ?? cache.getFirstLinkpathDest(decoded, note.path)
    const ext = file && mediaExtension('', file.name, this.plugin.prefs.imageOptions)
    return file && ext ? { file, ext } : null
  }

  private async destination(note: TFile): Promise<string> {
    const { imageFolder: template, imageOptions } = this.plugin.prefs
    if (imageOptions.destination === 'obsidian') {
      const path = await this.plugin.app.fileManager.getAvailablePathForAttachment('image.png', note.path)
      return parentPath(path)
    }
    return imageFolder(template, note.path, imageOptions.destination)
  }

  private embed(note: TFile, image: TFile, original?: string, label = ''): string {
    const style = this.plugin.prefs.imageOptions.linkStyle
    const { fileManager, metadataCache } = this.plugin.app
    const native = fileManager.generateMarkdownLink(image, note.path)
    if (style === 'preserve' && !original && !native.startsWith('[[')) return '!' + native
    const wiki = style === 'wiki' || (style === 'preserve' && (original?.startsWith('![[') ?? native.startsWith('[[')))
    if (wiki) {
      const alias = original?.startsWith('![[') ? original.slice(3, -2).match(/\|.*$/)?.[0] ?? '' :
        label && !/[[\]|\r\n]/.test(label) ? '|' + label : ''
      const preferred = native.startsWith('[[') ? native.slice(2, -2).split('|')[0] : image.path
      const resolved = metadataCache.getFirstLinkpathDest(preferred, note.path)
      const path = resolved && resolved.path !== image.path ? image.path : preferred
      if (!/[[\]#|]/.test(path)) return '![[' + path + alias + ']]'
    }
    const url = markdownImageUrl(note.path, image.path)
    const unchangedMarkup = original && replaceImageUrl(original, url)
    if (unchangedMarkup) return unchangedMarkup
    const alt = label.replace(/[\\[\]]/g, (char) => '\\' + char)
    return '![' + alt + '](' + url + ')'
  }

  private async save(note: TFile, folder: string, original: string, ext: string, bytes: ArrayBuffer, linked: boolean, caption: string): Promise<TFile> {
    const { imagesToJpeg, imageOptions } = this.plugin.prefs
    const { compressionFormat, compressionQuality, compressMinKb, fileName, reuse } = imageOptions
    if (ext === 'png' && (linked ? imageOptions.compressLinked : imagesToJpeg) && bytes.byteLength >= compressMinKb * 1024) {
      const compressed = await compressPng(bytes, compressionFormat, compressionQuality / 100).catch(() => null)
      if (compressed && compressed.byteLength < bytes.byteLength) {
        bytes = compressed
        ext = compressionFormat === 'jpeg' ? 'jpg' : 'webp'
      }
    }
    return this.storage.save(folder, ext, bytes, { template: fileName, reuse, notePath: note.path, original, caption })
  }

  private async saveRemote(note: TFile, folder: string, url: string, caption: string): Promise<TFile> {
    const { ext, bytes } = await downloadMedia(url, this.plugin.prefs.imageOptions)
    return this.save(note, folder, urlFileName(url), ext, bytes, true, caption)
  }

  private remoteEdit(note: TFile, image: TFile, remote: NoteImage, source: string): Edit {
    const filename = this.embed(note, image, source.slice(remote.start, remote.end), remote.alt)
    return { from: remote.start, to: remote.end, text: filename + imageSource(remote.url, image.extension, this.plugin.prefs.imageOptions.keepImageSource) }
  }

  async localize(editor: Editor, info: NoteEditor, range?: Range): Promise<void> {
    const note = info.file
    if (!this.plugin.prefs.imageTools || note?.extension !== 'md' || this.localizing.has(note)) return
    this.localizing.add(note)
    try {
      await this.localizeNote(editor, info, note, range)
    } catch (error) {
      console.warn('[hanxun-aloud] localize images', error)
      new Notice(t('imagesFailed', 1))
    } finally {
      this.localizing.delete(note)
    }
  }

  private async localizeNote(editor: Editor, info: NoteEditor, note: TFile, range?: Range): Promise<void> {
    const { vault } = this.plugin.app
    const before = editor.getValue()
    const folder = await this.destination(note)
    let images = this.noteImages(before, note)
    if (range) {
      const { from, to } = range
      if (from === to) {
        const atCursor = (image: NoteImage) => image.start <= from && from <= image.end &&
          (remoteImageUrl(image.url) || this.resolveImage(note, image.url))
        const match = images.find((image) => image.start < from && atCursor(image)) ?? images.find(atCursor)
        images = match ? [match] : []
      } else {
        images = images.filter((image) => image.start < to && from < image.end)
      }
    }
    const edits: Edit[] = []
    let failed = 0
    const attempt = async (run: () => Promise<Edit>): Promise<void> => {
      try {
        edits.push(await run())
      } catch (error) {
        failed++
        console.warn('[hanxun-aloud] localize image', error)
      }
    }
    for (const image of images) {
      if (remoteImageUrl(image.url)) {
        await attempt(async () => this.remoteEdit(note, await this.saveRemote(note, folder, image.url, image.alt), image, before))
        continue
      }
      const local = this.resolveImage(note, image.url)
      if (!local || parentPath(local.file.path) === folder) continue
      await attempt(async () => {
        const { file, ext } = local
        const saved = await this.save(note, folder, file.name, ext, await vault.readBinary(file), true, image.alt)
        return this.remoteEdit(note, saved, image, before)
      })
    }

    if (edits.length) {
      if (info.file !== note || editor.getValue() !== before) {
        new Notice(t('imagesNoteChanged'))
      } else {
        this.applyEdits(editor, edits)
        new Notice(t('imagesLocalized', edits.length))
      }
    } else if (!failed) {
      new Notice(t('imagesNothingToLocalize'))
    }
    if (failed) new Notice(t('imagesFailed', failed))
  }

  private async followNote(note: TFile, previous: string): Promise<void> {
    const { imageFolder: template, imageOptions } = this.plugin.prefs
    if (imageOptions.destination !== 'note' || excludedImageNote(imageOptions.excludedFolders, previous) || !template.includes('${notename}')) return
    const { fileManager, vault } = this.plugin.app
    try {
      const from = imageFolder(template, previous)
      const to = imageFolder(template, note.path)
      const folder = vault.getFolderByPath(from)
      if (!folder || from === to) return
      if (vault.getAbstractFileByPath(to)) throw new Error('Destination already exists')
      await this.storage.ensureFolder(parentPath(to))
      await fileManager.renameFile(folder, to)
    } catch (error) {
      console.warn('[hanxun-aloud] move image folder', error)
      new Notice(t('imagesMoveFailed'))
    }
  }
}

function pastedMarkdown(html: string, options: ImageOptions): string {
  if (!(options.audio || options.video) || !/<(?:audio|video)\b/i.test(html)) return htmlToMarkdown(html)
  const doc = new DOMParser().parseFromString(html, 'text/html')
  for (const player of Array.from(doc.querySelectorAll('audio, video'))) {
    if (!(player.localName === 'audio' ? options.audio : options.video)) continue
    const url = player.getAttribute('src') || player.querySelector('source[src]')?.getAttribute('src')
    if (!url || !remoteImageUrl(url)) continue
    // 用转换器认识的嵌入标记保留播放器在原文中的位置。
    const embed = doc.createElement('img')
    embed.setAttribute('src', url)
    embed.alt = player.getAttribute('title') ?? ''
    player.replaceWith(embed)
  }
  return htmlToMarkdown(doc.body.outerHTML)
}

function hasClipboardText(plain: string, html: string): boolean {
  if (plain.trim()) return true
  if (!html) return false
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return !!doc.body.querySelector('table') || !!doc.body.textContent?.trim()
}

async function compressPng(bytes: ArrayBuffer, format: 'jpeg' | 'webp', quality: number): Promise<ArrayBuffer | null> {
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
  try {
    const canvas = activeDocument.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    if (!context) return null
    if (format === 'jpeg') {
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
    }
    context.drawImage(image, 0, 0)
    const mime = 'image/' + format
    const compressed = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality))
    return compressed?.type === mime ? compressed.arrayBuffer() : null
  } finally {
    image.close()
  }
}

async function downloadMedia(url: string, options: ImageOptions): Promise<{ ext: string; bytes: ArrayBuffer }> {
  if (/^data:/i.test(url)) {
    const comma = url.indexOf(',')
    const header = url.slice(5, comma)
    const ext = mediaExtension(header, '', options)
    if (comma < 0 || !ext) throw new Error('Unsupported data image format')
    const data = decodeURIComponent(url.slice(comma + 1))
    const bytes = /;base64$/i.test(header)
      ? Uint8Array.from(atob(data), (char) => char.charCodeAt(0))
      : new TextEncoder().encode(data)
    return { ext, bytes: bytes.buffer }
  }
  const response = await mediaRequest(url, mediaKind('', url) ? 120_000 : 10_000)
  const type = Object.entries(response.headers).find(([key]) => key.toLowerCase() === 'content-type')?.[1] ?? ''
  const bytes = response.arrayBuffer
  const ext = sniffImage(bytes) ?? mediaExtension(type, new URL(url).pathname, options)
  if (response.status < 200 || response.status === 206 || response.status >= 300 || !ext || !bytes.byteLength) throw new Error('Media download failed')
  return { ext, bytes }
}

async function mediaRequest(url: string, timeoutMs: number) {
  let timer = 0
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = window.setTimeout(() => reject(new Error('Media download timed out')), timeoutMs)
  })
  try {
    return await Promise.race([requestUrl({ url, throw: false }), timeout])
  } finally {
    window.clearTimeout(timer)
  }
}
