// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TFile, Vault } from 'obsidian'
import type { ImageDestination, ImageOptions } from './preferences'
import { mediaTitle } from './title'

export const DEFAULT_IMAGE_FOLDER = '_localimage/${notename}'

export function imageFolder(template: string, notePath: string, destination: Exclude<ImageDestination, 'obsidian'> = 'note'): string {
  const value = template.trim().replace(/\\/g, '/')
  if (value.startsWith('//')) throw new Error('Invalid relative image folder')
  const normalized = (destination === 'vault' ? value.replace(/^\//, '') : value)
    .replace(/^\.\//, '').replace(/\/+$/, '')
  const parts = normalized === '.' || (destination === 'vault' && value === '/') ? [] : normalized.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..' || /[<>:"|?*\p{Cc}]/u.test(part))) {
    throw new Error('Invalid relative image folder')
  }
  const base = destination === 'note' ? notePath.split('/').slice(0, -1) : []
  const templateParts = parts.map((part) => part.replaceAll('${notename}', () => noteName(notePath)))
  return [...base, ...templateParts].join('/').normalize('NFC')
}

const noteName = (path: string): string => (path.split('/').pop() ?? '').replace(/\.md$/i, '')

export function imageName(
  template: string, ext: string, hash: string, notePath: string, originalName: string, caption = '', now = new Date(),
): string {
  const base = (originalName.split(/[\\/]/).pop() ?? '').replace(/\.[^.]+$/, '')
  // 网页图片常是哈希、UUID、随机串这类乱码名，放进文件名里也认不出，换成 image
  const filename = /^[0-9a-f]{16,}$|^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(base) ||
    /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])[A-Za-z0-9]{20,}$/.test(base) ? '' : base
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('')
  const note = noteName(notePath)
  // 这篇存过的图再收一次（换了目录），原名里已经有笔记名，去掉再拼
  const saved = base.startsWith(note) && /^(?:$|[- ])/.test(base.slice(note.length))
  const title = mediaTitle(caption) || mediaTitle(saved ? base.slice(note.length + 1) : base)
  const values: Record<string, string> = { hash, originalname: filename || 'image', notename: note, date, title }
  // 没有说明时连它前后的连接符一起去掉，不留「摘录-」
  const wanted = title ? template : template.replace(/[-_ ]*\$\{title\}/g, '').replace(/^[-_ ]+/, '')
  const expanded = (wanted || '${notename}').replace(/\$\{(hash|originalname|notename|date|title)\}/g, (_, key: string) => values[key])
  const stem = Array.from(expanded.replace(/[<>:"/\\|?*\p{Cc}]/gu, '-').trim())
    .slice(0, 100).join('').replace(/[. ]+$/, '')
  const safeStem = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(stem) ? '_' + stem : stem
  return (safeStem || hash) + '.' + ext
}

export const parentPath = (path: string): string => path.split('/').slice(0, -1).join('/')

const IMAGE_TYPES = new Map([
  ['image/png', 'png'], ['image/jpeg', 'jpg'], ['image/jpg', 'jpg'], ['image/gif', 'gif'], ['image/webp', 'webp'],
  ['image/svg+xml', 'svg'], ['image/avif', 'avif'], ['image/bmp', 'bmp'], ['image/x-icon', 'ico'],
  ['image/vnd.microsoft.icon', 'ico'], ['image/tiff', 'tiff'],
])
const IMAGE_EXTENSIONS = new Set([...IMAGE_TYPES.values(), 'jpeg', 'tif'])

export function imageExtension(type: string, name = ''): string | null {
  const mime = type.split(';')[0].trim().toLowerCase()
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
  return IMAGE_TYPES.get(mime) ??
    ((!mime || mime === 'application/octet-stream') && IMAGE_EXTENSIONS.has(ext) ? ext : null)
}

type MediaOptions = Pick<ImageOptions, 'audio' | 'video'>

const mediaTypes = {
  audio: new Map([
    ['audio/mpeg', 'mp3'], ['audio/mp3', 'mp3'], ['audio/mp4', 'm4a'], ['audio/x-m4a', 'm4a'],
    ['audio/ogg', 'ogg'], ['audio/wav', 'wav'], ['audio/x-wav', 'wav'], ['audio/flac', 'flac'],
    ['audio/x-flac', 'flac'], ['audio/webm', 'webm'], ['audio/opus', 'opus'], ['audio/aac', 'aac'],
  ]),
  video: new Map([
    ['video/mp4', 'mp4'], ['video/webm', 'webm'], ['video/quicktime', 'mov'],
    ['video/x-matroska', 'mkv'], ['video/ogg', 'ogv'], ['video/x-m4v', 'm4v'],
  ]),
}

export function mediaKind(type: string, name: string): keyof MediaOptions | null {
  const mime = type.split(';')[0].trim().toLowerCase()
  if (mime.startsWith('image/')) return null
  if (mime.startsWith('audio/')) return 'audio'
  if (mime.startsWith('video/')) return 'video'
  const ext = /\.([a-z0-9]+)$/i.exec(name.split(/[?#]/)[0])?.[1].toLowerCase()
  if (ext && [...mediaTypes.video.values()].includes(ext)) return 'video'
  if (ext && [...mediaTypes.audio.values()].includes(ext)) return 'audio'
  return null
}

export function mediaExtension(type: string, name: string, options: MediaOptions): string | null {
  const mime = type.split(';')[0].trim().toLowerCase()
  const kind = mediaKind(mime, name)
  if (!kind) return imageExtension(type, name)
  if (!options[kind]) return null
  if (!mime || mime === 'application/octet-stream') return name.split(/[?#]/)[0].split('.').pop()!.toLowerCase()
  return mediaTypes[kind].get(mime) ?? null
}

export function imageSource(url: string, ext: string, keep: boolean): string {
  if (!keep || !imageExtension('', 'file.' + ext) || !/^https?:\/\//i.test(url)) return ''
  const safe = url.replaceAll('<', '%3C').replaceAll('>', '%3E').replaceAll('\n', '%0A').replaceAll('\r', '%0D')
  return '<!-- ' + safe + ' -->'
}

export function sniffImage(bytes: ArrayBuffer): string | null {
  const head = new Uint8Array(bytes, 0, Math.min(4096, bytes.byteLength))
  const starts = (...magic: number[]) => magic.every((value, index) => head[index] === value)
  const ascii = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to))
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png'
  if (starts(0xff, 0xd8, 0xff)) return 'jpg'
  if (/^GIF8[79]a$/.test(ascii(0, 6))) return 'gif'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  if (ascii(4, 8) === 'ftyp' && /avif|avis/.test(ascii(8, 40))) return 'avif'
  if (head.length >= 14 && ascii(0, 2) === 'BM') return 'bmp'
  if (starts(0, 0, 1, 0)) return 'ico'
  if (starts(0x49, 0x49, 0x2a, 0) || starts(0x4d, 0x4d, 0, 0x2a)) return 'tiff'
  const start = new TextDecoder().decode(head).replace(/^\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*/, '')
  return /^<svg(?:\s|>)/i.test(start) ? 'svg' : null
}

export function markdownImageUrl(notePath: string, imagePath: string): string {
  const from = notePath.split('/').slice(0, -1)
  const to = imagePath.split('/')
  let common = 0
  while (common < from.length && from[common] === to[common]) common++
  const tail = to.slice(common).map((part) => encodeURIComponent(part)
    .replace(/[!'()*]/g, (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase())).join('/')
  return '../'.repeat(from.length - common) + tail
}

interface Naming {
  template: string
  reuse: boolean
  notePath: string
  original: string
  caption?: string
}

export class ImageStorage {
  private readonly pending = new Map<string, Promise<TFile>>()

  constructor(private readonly vault: Vault) {}

  async ensureFolder(path: string): Promise<void> {
    let folder = ''
    for (const part of path.split('/').filter(Boolean)) {
      folder = folder ? folder + '/' + part : part
      if (this.vault.getFolderByPath(folder)) continue
      try {
        await this.vault.createFolder(folder)
      } catch (error) {
        if (!this.vault.getFolderByPath(folder)) throw error
      }
    }
  }

  async save(
    folder: string, ext: string, bytes: ArrayBuffer,
    { template, reuse, notePath, original, caption }: Naming = { template: '${hash}', reuse: true, notePath: '', original: '' },
  ): Promise<TFile> {
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    const hex = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
    const name = imageName(template, ext, hex.slice(0, 32), notePath, original, caption)
    const legacy = reuse ? imageName(template, ext, hex, notePath, original, caption) : name
    const key = folder.toLowerCase()
    const previous = this.pending.get(key)
    const write = (previous?.catch(() => undefined) ?? Promise.resolve())
      .then(() => this.write(folder, name, legacy, bytes, reuse))
    this.pending.set(key, write)
    try {
      return await write
    } finally {
      if (this.pending.get(key) === write) this.pending.delete(key)
    }
  }

  private async write(folder: string, name: string, legacy: string, bytes: ArrayBuffer, reuse: boolean): Promise<TFile> {
    const find = (path: string) => this.vault.getAbstractFileByPath(path) ??
      this.vault.getFolderByPath(folder || '/')?.children.find((file) => file.path.toLowerCase() === path.toLowerCase())
    const dot = name.lastIndexOf('.')
    await this.ensureFolder(folder)
    if (legacy !== name) {
      const oldPath = folder ? folder + '/' + legacy : legacy
      const previous = this.vault.getFileByPath(oldPath)
      if (previous && await this.sameBytes(previous, bytes)) return previous
    }
    for (let suffix = 0; ; suffix++) {
      const filename = suffix === 0 ? name : name.slice(0, dot) + ' ' + suffix + name.slice(dot)
      const path = folder ? folder + '/' + filename : filename
      const file = find(path)
      if (!file) return this.vault.createBinary(path, bytes)
      if (!reuse) continue
      const existing = this.vault.getFileByPath(file.path)
      if (existing && await this.sameBytes(existing, bytes)) return existing
    }
  }

  private async sameBytes(file: TFile, bytes: ArrayBuffer): Promise<boolean> {
    if (file.stat.size !== bytes.byteLength) return false
    const existing = new Uint8Array(await this.vault.readBinary(file))
    const wanted = new Uint8Array(bytes)
    return existing.length === wanted.length && existing.every((value, index) => value === wanted[index])
  }
}

export interface ImageReference {
  url: string
  alt: string
  start: number
  end: number
  from: number
  to: number
}

// 跳过 YAML、围栏代码和行内代码，只在正文里找图片地址。
function imageText(text: string): string {
  const frontMatter = /^(?:\uFEFF)?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?=\r?\n|$)/
  const ignored = /(^[ \t]{0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]{0,3}\2[`~]*[ \t]*$|(?![\s\S])))|(`+)[\s\S]*?\3|<!--[\s\S]*?(?:-->|(?![\s\S]))/gm
  const blank = (block: string) => block.replace(/[^\r\n]/g, ' ')
  return text.replace(frontMatter, blank).replace(ignored, blank)
}

export const remoteImageUrl = (url: string): boolean => /^(?:https?:\/\/|data:(?:image|audio|video)\/)/i.test(url)

export function remoteImages(text: string): ImageReference[] {
  return imageReferences(text).filter(({ url }) => remoteImageUrl(url))
}

export function imageReferences(text: string): ImageReference[] {
  const visible = imageText(text)
  const wiki = /(?<!\\)!\[\[([^\]|\r\n]+)(?:\|([^\]\r\n]+))?\]\]/g
  const links = Array.from(visible.matchAll(wiki), (m) => ({
    url: m[1], alt: m[2] ?? '', start: m.index, end: m.index + m[0].length,
    from: m.index + 3, to: m.index + 3 + m[1].length,
  }))
  return [...inlineImages(visible), ...links].sort((a, b) => a.start - b.start)
}

export function replaceImageUrl(markup: string, url: string): string | null {
  const image = inlineImages(markup)[0]
  if (image?.start !== 0) return null
  return markup.slice(0, image.from) + url + markup.slice(image.to)
}

function inlineImages(text: string): ImageReference[] {
  const pattern = /(?<!\\)!\[((?:\\.|[^\]\\\n])*)\]\([ \t]*(?:<([^>\n]+)>|((?:[^\s()<>]|\([^()\n]*\))+))/g
  const closing = /[ \t]*(?:(?:"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\((?:\\.|[^)\\\n])*\))[ \t]*)?\)/y
  return Array.from(text.matchAll(pattern)).flatMap((match) => {
    closing.lastIndex = match.index + match[0].length
    const tail = closing.exec(text)
    if (tail === null) return []
    const url = match[2] ?? match[3]
    const to = tail.index - (match[2] ? 1 : 0)
    return [{
      url,
      alt: match[1].replace(/\\(.)/g, '$1'),
      start: match.index,
      end: tail.index + tail[0].length,
      from: to - url.length,
      to,
    }]
  })
}
