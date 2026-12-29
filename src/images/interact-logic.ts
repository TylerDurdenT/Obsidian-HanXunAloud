// SPDX-License-Identifier: AGPL-3.0-or-later
// Obsidian 1.13+ 图片交互的纯逻辑：不依赖 Obsidian 运行时，便于单元测试。
import { imageReferences } from './storage'
import type { ImageReference } from './storage'

export const LIGHTBOX_MODES = ['default', 'double-click', 'disabled'] as const
export type LightboxMode = typeof LIGHTBOX_MODES[number]

export interface ImageInteractOptions {
  /** 实时预览里单击图片直接展开 Markdown 链接（恢复 1.13 前的编辑手感） */
  revealOnClick: boolean
  /** 键盘方向键或光标移到图片上时自动展开 Markdown 链接 */
  revealOnCursor: boolean
  /** 原生全屏查看器的触发方式：default 跟随默认、double-click 仅双击或 Alt+单击、disabled 完全禁用 */
  lightbox: LightboxMode
  /** 隐藏缩放角标并忽略选中图片时的 + / - / 0 缩放快捷键 */
  blockResize: boolean
  /** 编辑器右键菜单里加上复制图片网址、原网页链接、Markdown 链接与浏览器打开 */
  imageLinkMenu: boolean
  /** 在 Obsidian 原生全屏灯箱顶栏补上复制图片、复制链接、定位文件/浏览器打开按钮 */
  lightboxActions: boolean
  /** 修复 Obsidian 1.13.4+ 嵌入本地视频点不到播放控件的问题 */
  fixVideoClicks: boolean
}

export const DEFAULT_IMAGE_INTERACT: ImageInteractOptions = {
  revealOnClick: false,
  revealOnCursor: false,
  lightbox: 'default',
  blockResize: false,
  imageLinkMenu: false,
  lightboxActions: false,
  fixVideoClicks: false,
}

export function readImageInteract(raw: unknown): ImageInteractOptions {
  const v = raw && typeof raw === 'object' ? raw as Partial<ImageInteractOptions> : {}
  const d = DEFAULT_IMAGE_INTERACT
  return {
    revealOnClick: v.revealOnClick === true,
    revealOnCursor: v.revealOnCursor === true,
    lightbox: LIGHTBOX_MODES.find((m) => v.lightbox === m) ?? d.lightbox,
    blockResize: v.blockResize === true,
    imageLinkMenu: v.imageLinkMenu === true,
    lightboxActions: v.lightboxActions === true,
    fixVideoClicks: v.fixVideoClicks === true,
  }
}

/** 图片总开关（imageTools）关着时一项都不生效，和本地化那几项一样（2026-12-11 作者定图片功能默认关、收在总开关下） */
export function activeInteract(imageTools: boolean, o: ImageInteractOptions): ImageInteractOptions {
  return imageTools ? o : DEFAULT_IMAGE_INTERACT
}

export function hasAnyInteract(o: ImageInteractOptions): boolean {
  return o.revealOnClick || o.revealOnCursor || o.lightbox !== 'default' ||
    o.blockResize || o.imageLinkMenu || o.lightboxActions || o.fixVideoClicks
}

export const CLS_NO_RESIZE = 'hanxun-aloud-img-no-resize'
export const CLS_NO_ZOOM = 'hanxun-aloud-img-no-zoom'
export const CLS_FIX_VIDEO = 'hanxun-aloud-fix-video'
export const INTERACT_BODY_CLASSES = [CLS_NO_RESIZE, CLS_NO_ZOOM, CLS_FIX_VIDEO] as const

export function interactBodyClasses(o: ImageInteractOptions): string[] {
  const out: string[] = []
  if (o.blockResize) out.push(CLS_NO_RESIZE)
  if (o.lightbox === 'disabled') out.push(CLS_NO_ZOOM)
  if (o.fixVideoClicks) out.push(CLS_FIX_VIDEO)
  return out
}

export const DRAG_TOLERANCE = 6

export interface PointerStart {
  pointerType: string
  x: number
  y: number
}

/** 鼠标按住拖了一段距离不算单击图片；触摸点击只在不是滚动时才发 click，不按距离判 */
export function isDrag(start: PointerStart | null, x: number, y: number): boolean {
  if (!start || start.pointerType !== 'mouse') return false
  return Math.hypot(x - start.x, y - start.y) > DRAG_TOLERANCE
}

export interface ClickInfo {
  button: number
  altKey: boolean
  otherModifier: boolean
  defaultPrevented: boolean
  /** 实时预览正文行里的图片（不含提示框、callout、阅读视图） */
  inLivePreviewLineImage: boolean
  /** 该图片当前处于 Obsidian 1.13+ 的选中态（is-selected） */
  selectedImage: boolean
  /** 点在图片右上角的全屏放大按钮上 */
  zoomAction: boolean
  /** 点在图片右上角的 </> 展开源码按钮上 */
  editAction: boolean
  /** 点在阅读视图或嵌入预览里的普通图片上 */
  readingPreviewImage: boolean
  /** 点在图片右下角的拖拽缩放角标上 */
  resizeCorner: boolean
}

export type ClickAction = 'reveal' | 'lightbox' | 'block' | 'pass'

export function decideClick(o: ImageInteractOptions, c: ClickInfo): ClickAction {
  if (c.defaultPrevented || c.button !== 0 || c.otherModifier) return 'pass'
  if (c.editAction || c.resizeCorner) return 'pass'
  if (c.altKey) {
    if (o.lightbox === 'double-click' && (c.inLivePreviewLineImage || c.readingPreviewImage) && !c.zoomAction) {
      return 'lightbox'
    }
    return 'pass'
  }
  if (o.revealOnClick && c.inLivePreviewLineImage && !c.zoomAction) return 'reveal'
  if (o.lightbox === 'disabled') {
    if (c.zoomAction) return 'block'
    if (c.inLivePreviewLineImage && c.selectedImage) return 'block'
    if (c.readingPreviewImage) return 'block'
  } else if (o.lightbox === 'double-click') {
    // 单击不再误触全屏灯箱；双击或 Alt+单击再打开（右上角放大按钮照常可用）
    if (c.inLivePreviewLineImage && c.selectedImage && !c.zoomAction) return 'block'
    if (c.readingPreviewImage) return 'block'
  }
  return 'pass'
}

export interface DblClickInfo {
  button: number
  modifier: boolean
  inLivePreviewLineImage: boolean
  readingPreviewImage: boolean
  resizeCorner: boolean
  editAction: boolean
}

export type DblClickAction = 'lightbox' | 'block' | 'pass'

export function decideDblClick(o: ImageInteractOptions, d: DblClickInfo): DblClickAction {
  if (d.resizeCorner && o.blockResize) return 'block'
  if (d.button !== 0 || d.modifier || d.editAction || d.resizeCorner) return 'pass'
  if (o.lightbox === 'double-click' && (d.inLivePreviewLineImage || d.readingPreviewImage)) return 'lightbox'
  if (o.lightbox === 'disabled' && (d.inLivePreviewLineImage || d.readingPreviewImage)) return 'block'
  return 'pass'
}

export interface KeyInfo {
  key: string
  code: string
  modifier: boolean
  imageSelected: boolean
}

const SPACE_KEYS = new Set([' ', 'Spacebar', 'Space'])
const SIZE_KEYS = new Set(['+', '=', '-', '0'])

export function shouldBlockKey(o: ImageInteractOptions, k: KeyInfo): boolean {
  if (k.modifier || !k.imageSelected) return false
  if (o.blockResize && SIZE_KEYS.has(k.key)) return true
  if (o.lightbox !== 'default' && (SPACE_KEYS.has(k.key) || k.code === 'Space')) return true
  return false
}

export interface ImageLinkInfo {
  ref: ImageReference
  /** 笔记里的完整 Markdown 片段，如 ![alt](https://...) 或 ![[a.png|300]] */
  markdown: string
  /** 图片本身就是 http(s) 网络链接时的地址 */
  remoteUrl: string | null
  /** 紧跟在图片后面的 <!-- https://... --> 注释里保留的原网址 */
  keptUrl: string | null
}

/** 提取紧跟在本地图片后面的 <!-- https://... --> 保留原链接 */
export function keptSourceAfter(text: string, end: number): string | null {
  const tail = text.slice(end, end + 4096)
  const m = /^[ \t]*<!--\s*(https?:\/\/[^\s<>]+)\s*-->/i.exec(tail)
  return m ? m[1] : null
}

function buildLinkInfo(text: string, ref: ImageReference): ImageLinkInfo {
  const remoteUrl = /^https?:\/\//i.test(ref.url) ? ref.url : null
  const keptUrl = remoteUrl ? null : keptSourceAfter(text, ref.end)
  return { ref, markdown: text.slice(ref.start, ref.end), remoteUrl, keptUrl }
}

/** 找到光标（或整行）命中的图片引用，并顺手读出紧跟其后的原链接注释 */
export function imageLinkAt(text: string, offset: number): ImageLinkInfo | null {
  const refs = imageReferences(text)
  const hit = refs.find((r) => r.start < offset && offset <= r.end) ??
    refs.find((r) => r.start <= offset && offset <= r.end)
  if (hit) return buildLinkInfo(text, hit)
  // 如果光标正好落在紧跟图片的 <!-- https://... --> 注释里，也认作这张图
  for (const r of refs) {
    const tail = text.slice(r.end, r.end + 4096)
    const m = /^[ \t]*<!--\s*(https?:\/\/[^\s<>]+)\s*-->/i.exec(tail)
    if (m && offset > r.end && offset <= r.end + m[0].length) return buildLinkInfo(text, r)
  }
  return null
}

/** 根据渲染出来的图片 src（或 .image-embed 的 src 属性）反查笔记里的图片引用 */
export function matchImageBySrc(text: string, hints: string[]): ImageLinkInfo | null {
  const clean = hints.map((h) => h.trim()).filter(Boolean)
  if (clean.length === 0) return null
  const refs = imageReferences(text)
  const decode = (s: string): string => {
    try { return decodeURIComponent(s) } catch { return s }
  }
  for (const hint of clean) {
    const decoded = decode(hint)
    const exact = refs.find((r) => r.url === hint || decode(r.url) === decoded)
    if (exact) return buildLinkInfo(text, exact)
  }
  // Obsidian 渲染本地图时 img.src 是 app://local/.../<vault>/<path>?timestamp，按尾部路径匹配
  for (const hint of clean) {
    const stripped = decode(hint.split(/[?#]/)[0])
    const match = refs.find((r) => {
      if (/^https?:\/\//i.test(r.url)) return false
      const target = decode(r.url.split('|')[0]).replace(/^(?:\.\.\/)+/, '').replace(/^\.\//, '')
      return target !== '' && (stripped === target || stripped.endsWith('/' + target) || stripped.endsWith('/' + (target.split('/').pop() ?? '')))
    })
    if (match) return buildLinkInfo(text, match)
  }
  return null
}
