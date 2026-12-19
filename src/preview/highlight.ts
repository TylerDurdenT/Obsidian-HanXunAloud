// SPDX-License-Identifier: AGPL-3.0-or-later
// 阅读视图里标出正在念的那句。阅读视图是渲染出来的网页，和笔记原文的位置对不上，所以按字去找：
// 把渲染出来的字（去掉所有空白）接成一长串，在里面找这句念的字（也去掉空白），从上一句找到的地方往后找。
// 找到了用 CSS 的 Custom Highlight API 标出来（不改网页、不打断 Obsidian 的渲染），样子在 styles.css 的 ::highlight。
// 阅读视图只渲染看得见附近的几段，找不到时先让 Obsidian 滚到这句所在的行，等它渲染出来再找一次。
// 只认字：同一句话在一篇里出现两次时，从上一句往后找能挑对大多数情况，挑错了也只是标错地方，不影响念。
import { brush, BoxRect } from '../../vendor/hanxunreader/core/src/brush'
import { brushOn } from '../ink'

const NAME = 'hanxun-aloud'

interface Spot {
  node: Text
  offset: number
}

/** 渲染出来的字去掉空白后的一长串，和每个字在哪个文字节点的第几位 */
function textOf(root: HTMLElement): { text: string; spots: Spot[] } {
  const spots: Spot[] = []
  let text = ''
  const walker = root.doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const p = n.parentElement
      return p && p.closest('pre, .frontmatter, .frontmatter-container, .mod-header, .metadata-container, .markdown-embed, .internal-embed, script, style')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT
    },
  })
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const s = n.data
    for (let i = 0; i < s.length; i++) {
      if (/\s/.test(s[i])) continue
      text += s[i]
      spots.push({ node: n, offset: i })
    }
  }
  return { text, spots }
}

/** 在阅读视图这个能滚的框里画一层：方框换成相对框里内容左上角的，跟着内容一起滚 */
function boxesIn(root: HTMLElement, range: Range): BoxRect[] {
  const o = root.getBoundingClientRect()
  return Array.from(range.getClientRects()).map((r) => {
    const left = r.left - o.left + root.scrollLeft
    const top = r.top - o.top + root.scrollTop
    return { left, top, right: left + r.width, bottom: top + r.height, width: r.width, height: r.height }
  })
}

const squeeze = (s: string) => s.replace(/\s+/g, '')

/** 渲染出来的字里多出来的（脚注的上标号、标签……）会让整句找不到，这时找开头一截和结尾一截，中间允许多出几个字 */
const PIECE = 6
const SLACK = 24

/** 在 text 里找 needle，从 from 往后找、找不到再从头找；返回 [开头, 结尾) */
export function find(text: string, needle: string, from: number): [number, number] | null {
  for (const start of [Math.min(from, text.length), 0]) {
    const at = text.indexOf(needle, start)
    if (at >= 0) return [at, at + needle.length]
  }
  if (needle.length < PIECE * 2) return null
  const head = needle.slice(0, PIECE)
  const tail = needle.slice(-PIECE)
  for (const start of [Math.min(from, text.length), 0]) {
    for (let at = text.indexOf(head, start); at >= 0; at = text.indexOf(head, at + 1)) {
      const t = text.indexOf(tail, at + needle.length - PIECE - SLACK)
      if (t >= at && t + PIECE - at <= needle.length + SLACK) return [at, t + PIECE]
    }
  }
  return null
}

export class PreviewHighlight {
  /** 上一句在接起来的字串里的结尾，下一句从这里往后找 */
  private after = 0

  /** 标在哪个窗口里（笔记可以拖成独立窗口，每个窗口有自己的 CSS.highlights） */
  private win: Window & typeof globalThis = window

  private supportedIn(w: Window & typeof globalThis): boolean {
    return typeof w.CSS !== 'undefined' && 'highlights' in w.CSS
  }

  reset(): void {
    this.after = 0
    this.clear()
    this.cached = null
    this.watcher?.disconnect()
  }

  /** 毛笔那一层（阅读视图里自己画，编辑器里交给 CodeMirror 的 layer） */
  private layer: HTMLElement | null = null

  /** 标着的那句 */
  private range: Range | null = null
  /** 渲染出来的字接成的一长串，阅读视图的网页变了才重算（每句都从头走一遍整篇，长笔记会卡） */
  private cached: { root: HTMLElement; text: string; spots: Spot[] } | null = null
  private watcher: MutationObserver | null = null

  private index(root: HTMLElement): { text: string; spots: Spot[] } {
    if (this.cached?.root === root) return this.cached
    this.watcher?.disconnect()
    const built = { root, ...textOf(root) }
    this.cached = built
    // 只认正文变了；我们自己挂上去的毛笔那一层不算
    this.watcher = new MutationObserver((records) => {
      const ours = (n: Node) => n.instanceOf(Element) && n.hasClass('hanxun-aloud-brush-layer')
      if (records.some((r) => !(r.type === 'childList' && [...Array.from(r.addedNodes), ...Array.from(r.removedNodes)].every(ours)))) {
        this.cached = null
        this.watcher?.disconnect()
      }
    })
    this.watcher.observe(root, { childList: true, subtree: true, characterData: true })
    return built
  }

  clear(): void {
    this.layer?.parentElement?.removeClass('hanxun-aloud-brush-host')
    this.layer?.detach()
    this.layer = null
    this.range = null
    if (this.supportedIn(this.win)) this.win.CSS.highlights.delete(NAME)
  }

  private drawBrush(root: HTMLElement, range: Range): void {
    this.layer?.parentElement?.removeClass('hanxun-aloud-brush-host')
    this.layer?.detach()
    this.layer = null
    if (!brushOn(root.doc)) return
    // 那一层贴着能滚的框定位：给框加个类，不用 :has
    root.addClass('hanxun-aloud-brush-host')
    const layer = root.createDiv({ cls: 'hanxun-aloud-brush-layer' })
    layer.createSvg('svg').append(brush(boxesIn(root, range), { color: 'currentColor', opacity: 0.6 }))
    this.layer = layer
  }

  /** 在 root 里标出 sentence；找到了返回 true。找不到（那一段还没渲染出来）就不标，也不滚过去 */
  show(root: HTMLElement, sentence: string): boolean {
    const w = root.win as Window & typeof globalThis
    if (w !== this.win) this.clear()
    this.win = w
    if (!this.supportedIn(w)) return false
    const needle = squeeze(sentence)
    if (needle === '') return false
    const { text, spots } = this.index(root)
    const found = find(text, needle, this.after)
    if (!found) {
      this.clear()
      return false
    }
    const [at, end] = found
    this.after = end
    const a = spots[at]
    const b = spots[end - 1]
    const range = root.doc.createRange()
    range.setStart(a.node, a.offset)
    range.setEnd(b.node, b.offset + 1)
    w.CSS.highlights.set(NAME, new w.Highlight(range))
    this.drawBrush(root, range)
    this.range = range
    return true
  }

  /** 播放条上的「定位」：把标着的那句滚到中间，只滚这一次 */
  scrollTo(): boolean {
    const node = this.range?.startContainer
    const el = node?.instanceOf(Element) ? node : node?.parentElement
    if (!el) return false
    el.scrollIntoView({ block: 'center' })
    return true
  }

  /** 墨线跟着声音变粗变细的那个 CSS 变量设在哪：标着的那句所在的那一段，和毛笔那一层（设在 body 上整个窗口都要重算样式，长笔记会卡） */
  inkHosts(): HTMLElement[] {
    const out: HTMLElement[] = []
    const node = this.range?.commonAncestorContainer
    const block = (node?.instanceOf(Element) ? node : node?.parentElement)?.closest('p, li, td, th, blockquote, h1, h2, h3, h4, h5, h6, div')
    if (block?.instanceOf(HTMLElement)) out.push(block)
    if (this.layer) out.push(this.layer)
    return out
  }
}
