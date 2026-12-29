// SPDX-License-Identifier: AGPL-3.0-or-later
// 设置：存在插件目录的 data.json。字段名发出去以后只加不改（CLAUDE.md「不能随手改的约定」，test/conventions.test.ts 冻着）。
import { INK_PACE_MAX } from '../vendor/hanxunreader/contracts/src/level'
import { INK_FORMS, InkForm } from './ink'
import { DEFAULT_IMAGE_INTERACT, readImageInteract } from './images/interact-logic'
import type { ImageInteractOptions } from './images/interact-logic'
import { DEFAULT_IMAGE_OPTIONS, readImageOptions } from './images/preferences'
import type { ImageOptions } from './images/preferences'
import { DEFAULT_IMAGE_FOLDER } from './images/storage'
import { DEFAULT_PLAYLIST, readPlaylist } from './playlist/playlist'
import type { Playlist } from './playlist/playlist'
import { DEFAULT_RATE, RATE_MAX, RATE_MIN, VOICE_LANGS } from '../vendor/hanxunreader/shared/tts/Voices'

export interface Settings {
  /** 语速倍数，0.5～3 */
  rate: number
  /** 中文、英文选的音色（Edge 的音色名）；别的语言用 Edge 的默认音色 */
  voiceZh: string
  voiceEn: string
  /** 上次连上的是 protocol.ts 里 ROUTES 的第几种 */
  edgeRoute: number
  /** 编辑器的右键菜单里加上朗读、存成 MP3（2026-11-17 作者要的，默认开） */
  contextMenu: boolean
  /** 存 MP3 放在哪个文件夹：空的跟着 Obsidian 的附件设置，./ 开头的在笔记旁边，别的从库的根算（2026-11-17 加） */
  mp3Folder: string
  /** 念到那句的墨线什么样：brush 毛笔（默认，和汉埙阅读一样）、line 细线、wave 水波、none 只留淡底色（2026-11-17 加） */
  inkForm: InkForm
  /** 墨线跟着声音起伏的快慢：0 不动，1 很缓到 5 很灵。默认 1，作者要「不要太活泼」（2026-11-17；汉埙阅读默认 3） */
  inkPace: number
  /** 图片本地化整个功能的总开关。默认关：插件主要是用 Edge 念笔记，图片是附带的（2026-12-11 作者定）。关着时不接管粘贴拖入、不跟着改名、不加右键菜单、命令也不出现 */
  imageTools: boolean
  imagesEnabled: boolean
  imageFolder: string
  imagesToJpeg: boolean
  imageOptions: ImageOptions
  /** Obsidian 1.13+ 图片交互增强（点击/光标展开源码、灯箱触发、禁用缩放、右键复制链接、灯箱按钮、修复嵌入视频），默认全关 */
  imageInteract: ImageInteractOptions
  /** 朗读列表：排好的一串笔记、念到第几篇、加文件夹时的排法（2026-12-19 加） */
  playlist: Playlist
}

const firstVoice = (lang: string): string => VOICE_LANGS.find((l) => l.lang === lang)?.options[0]?.voice ?? ''

export const DEFAULTS: Settings = {
  rate: DEFAULT_RATE,
  voiceZh: firstVoice('zh'),
  voiceEn: firstVoice('en'),
  edgeRoute: 0,
  contextMenu: true,
  mp3Folder: '',
  inkForm: 'brush',
  inkPace: 1,
  imageTools: false,
  imagesEnabled: false,
  imageFolder: DEFAULT_IMAGE_FOLDER,
  imagesToJpeg: false,
  imageOptions: { ...DEFAULT_IMAGE_OPTIONS },
  imageInteract: { ...DEFAULT_IMAGE_INTERACT },
  playlist: { ...DEFAULT_PLAYLIST, items: [] },
}

/** data.json 读回来：坏的、缺的、出了范围的都换成默认值，多出来的字段原样留着（以后的版本写的） */
export function readSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d)
  const voice = (v: unknown, lang: string, d: string) =>
    typeof v === 'string' && (VOICE_LANGS.find((l) => l.lang === lang)?.options.some((o) => o.voice === v) ?? false) ? v : d
  const options = readImageOptions(r['imageOptions'], r['imagesToJpeg'] === true)
  return {
    ...r,
    rate: num(r['rate'], DEFAULTS.rate, RATE_MIN, RATE_MAX),
    voiceZh: voice(r['voiceZh'], 'zh', DEFAULTS.voiceZh),
    voiceEn: voice(r['voiceEn'], 'en', DEFAULTS.voiceEn),
    edgeRoute: Math.round(num(r['edgeRoute'], 0, 0, 99)),
    contextMenu: typeof r['contextMenu'] === 'boolean' ? r['contextMenu'] : DEFAULTS.contextMenu,
    mp3Folder: typeof r['mp3Folder'] === 'string' ? r['mp3Folder'] : DEFAULTS.mp3Folder,
    inkForm: (INK_FORMS as readonly unknown[]).includes(r['inkForm']) ? (r['inkForm'] as InkForm) : DEFAULTS.inkForm,
    inkPace: Math.round(num(r['inkPace'], DEFAULTS.inkPace, 0, INK_PACE_MAX)),
    // 没有这个字段的旧 data.json：之前已经打开过自动处理图片的，照旧开着
    imageTools: typeof r['imageTools'] === 'boolean' ? r['imageTools'] : r['imagesEnabled'] === true || options.localizeOnPaste || options.audio || options.video,
    imagesEnabled: r['imagesEnabled'] === true,
    imageFolder: typeof r['imageFolder'] === 'string' && r['imageFolder'].trim() ? r['imageFolder'] : DEFAULT_IMAGE_FOLDER,
    imagesToJpeg: r['imagesToJpeg'] === true,
    imageOptions: options,
    imageInteract: readImageInteract(r['imageInteract']),
    playlist: readPlaylist(r['playlist']),
  }
}

/**
 * 别的电脑改过的设置同步进来了：抄进手里这一份。不换对象，设置页、加文件夹的窗口可能正开着，
 * 它们手里拿的是同一个，换了的话它们之后改的就落不到盘上
 */
export function adoptSettings(mine: Settings, theirs: Settings): void {
  const { imageOptions, imageInteract, playlist } = mine
  Object.assign(mine, theirs, {
    imageOptions: Object.assign(imageOptions, theirs.imageOptions),
    imageInteract: Object.assign(imageInteract, theirs.imageInteract),
    playlist: Object.assign(playlist, theirs.playlist),
  })
}

/** 音色名写给人看：zh-CN-XiaoxiaoNeural → Xiaoxiao (zh-CN)，zh-CN-liaoning-XiaobeiNeural → Xiaobei (zh-CN-liaoning) */
export function voiceName(voice: string): string {
  const parts = voice.split('-')
  const name = (parts.pop() ?? voice).replace(/Neural$/, '').replace(/Multilingual$/, ' Multilingual')
  return `${name} (${parts.join('-')})`
}
