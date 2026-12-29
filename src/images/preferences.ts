// SPDX-License-Identifier: AGPL-3.0-or-later

export const IMAGE_DESTINATIONS = ['note', 'vault', 'obsidian'] as const
export const IMAGE_LINK_STYLES = ['preserve', 'wiki', 'markdown'] as const

export type ImageDestination = typeof IMAGE_DESTINATIONS[number]
export type ImageLinkStyle = typeof IMAGE_LINK_STYLES[number]

export interface ImageOptions {
  destination: ImageDestination
  fileName: string
  reuse: boolean
  linkStyle: ImageLinkStyle
  followNote: boolean
  contextMenu: boolean
  audio: boolean
  video: boolean
  keepImageSource: boolean
  localizeOnPaste: boolean
  compressLinked: boolean
  compressionFormat: 'jpeg' | 'webp'
  compressionQuality: number
  compressMinKb: number
  excludedFolders: string
}

export const DEFAULT_IMAGE_OPTIONS: ImageOptions = {
  destination: 'note',
  // 笔记名说明是哪篇的，说明（图注，没有就用像样的原名）说明是哪张（2026-12-29 作者定）
  fileName: '${notename}-${title}',
  reuse: true,
  linkStyle: 'preserve',
  followNote: true,
  contextMenu: true,
  audio: false,
  video: false,
  keepImageSource: false,
  localizeOnPaste: false,
  compressLinked: false,
  compressionFormat: 'jpeg',
  compressionQuality: 80,
  compressMinKb: 0,
  excludedFolders: '',
}

/** 上一版的默认名。设置是整份存盘的，存着它的人是没改过，跟着换成新默认 */
const OLD_DEFAULT_NAME = '${notename}-${originalname}'

export function readImageOptions(raw: unknown, legacyCompression = false): ImageOptions {
  const values = raw && typeof raw === 'object' ? raw as Partial<ImageOptions> : {}
  const defaults = DEFAULT_IMAGE_OPTIONS
  return {
    ...values,
    destination: IMAGE_DESTINATIONS.find((mode) => values.destination === mode) ?? defaults.destination,
    fileName: typeof values.fileName === 'string' && values.fileName.trim() && values.fileName !== OLD_DEFAULT_NAME ? values.fileName : defaults.fileName,
    reuse: typeof values.reuse === 'boolean' ? values.reuse : defaults.reuse,
    linkStyle: IMAGE_LINK_STYLES.find((style) => values.linkStyle === style) ?? defaults.linkStyle,
    followNote: typeof values.followNote === 'boolean' ? values.followNote : defaults.followNote,
    contextMenu: typeof values.contextMenu === 'boolean' ? values.contextMenu : defaults.contextMenu,
    audio: values.audio === true,
    video: values.video === true,
    keepImageSource: values.keepImageSource === true,
    localizeOnPaste: values.localizeOnPaste === true,
    compressLinked: typeof values.compressLinked === 'boolean' ? values.compressLinked : legacyCompression,
    compressionFormat: values.compressionFormat === 'webp' ? 'webp' : 'jpeg',
    compressionQuality: numberSetting(values.compressionQuality, defaults.compressionQuality, 1, 100),
    compressMinKb: numberSetting(values.compressMinKb, defaults.compressMinKb, 0, Number.MAX_SAFE_INTEGER),
    excludedFolders: typeof values.excludedFolders === 'string' ? values.excludedFolders : defaults.excludedFolders,
  }
}

function numberSetting(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(max, Math.max(min, value))) : fallback
}

export function excludedImageNote(setting: string, notePath: string): boolean {
  return setting.split('\n').some((value) => {
    const path = value.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
    return path !== '' && notePath.startsWith(path + '/')
  })
}
