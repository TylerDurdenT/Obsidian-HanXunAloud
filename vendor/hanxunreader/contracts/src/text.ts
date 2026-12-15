// SPDX-License-Identifier: AGPL-3.0-or-later
// 「一章的正文文字」只由这里给出。位置的下标、笔记的引文、朗读稿的每一句都按它算，
// 这样「决定读哪句」和「高亮哪段」用的是同一把尺子。
//
// 规则：按文档顺序取 body 里的文字节点，原样拼起来（不做 Unicode 规范化、不合并空白，
// 这样每个下标都能直接对回网页里的某个文字节点）；块级元素前面和 <br> 处补一个换行；
// 夹在块级元素之间、只有空白的文字节点（源文件的缩进）不算。脚注、注音也都算在里面，
// 因为笔记可能划在它们上面；朗读时要跳过的部分记在 silent 里，由切句去跳。
// 书里自带的目录页（一串指向书里别处的短链接）也记进 silent，规则照秦简OCR 听书的 epubread.rs。

/** 一个文字节点在 text 里从哪开始。它的字占 [start, start + node.data.length)。 */
export interface TextRun {
  node: Text
  start: number
}

export interface SectionText {
  text: string
  runs: TextRun[]
  /** 朗读时跳过的范围 [start, end)，按 start 排好、互不重叠 */
  silent: Array<[number, number]>
}

const BLOCK = new Set([
  'address', 'article', 'aside', 'blockquote', 'body', 'caption', 'dd', 'details', 'dialog', 'div', 'dl', 'dt',
  'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup',
  'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'summary', 'table', 'tbody', 'td', 'tfoot', 'th',
  'thead', 'tr', 'ul',
])

/** 里面的字根本不是正文，不进 text */
const IGNORED = new Set(['script', 'style', 'template', 'noscript', 'head', 'title'])

/** 朗读时跳过的元素：注音、页码、注释号、脚注尾注、目录，和我们自己标了 data-silent 的（PDF 行末断词的连字符） */
const SILENT_TAGS = new Set(['rt', 'rp', 'nav'])
const SILENT_TYPES = ['pagebreak', 'noteref', 'footnote', 'endnote', 'rearnote', 'toc']

const nameOf = (el: Element): string => (el.localName ?? el.nodeName).toLowerCase()

export function isBlock(node: Node | null): boolean {
  return node !== null && node.nodeType === 1 && BLOCK.has(nameOf(node as Element))
}

function isSilent(el: Element): boolean {
  if (SILENT_TAGS.has(nameOf(el))) return true
  const types = (el.getAttribute('epub:type') ?? el.getAttribute('type') ?? '').split(/\s+/)
  const role = el.getAttribute('role') ?? ''
  return types.some(t => SILENT_TYPES.includes(t)) || /^doc-(pagebreak|noteref|footnote|endnote|toc)$/.test(role)
    || el.hasAttribute('data-silent')
}

// 只有空白、而且紧挨着块级元素（或在块级元素的头尾）的文字节点，是源文件的排版缩进
function isLayoutWhitespace(t: Text): boolean {
  if (!/^[ \t\n\r\f]*$/.test(t.data)) return false
  const parent = t.parentNode
  const prev = t.previousSibling
  const next = t.nextSibling
  return isBlock(prev) || isBlock(next) || (isBlock(parent) && (prev === null || next === null))
}

// 书里自带的目录页：连着 TOC_RUN 段以上的「目录行」。目录行是不超过 TOC_LINE 个字、一半以上的字在书内链接里的一段；
// 已经在一串目录行里时，没做成链接、但不超过 TOC_PAGED 个字而且以页码结尾的一段（「后记 621」）也算。
// 紧挨在这一串前面的「目录」两个字一起跳过。字数不算空白。
const TOC_RUN = 3
const TOC_LINE = 60
const TOC_PAGED = 40
const TOC_WORDS = new Set(['目录', '目錄', '目次', 'contents', 'tableofcontents'])

// 有 scheme 的（http:、mailto:……）是书外的链接
const isInternalLink = (el: Element): boolean => {
  const href = el.getAttribute('href')
  return href !== null && !/^[a-z][a-z0-9+.-]*:/i.test(href.trim())
}

const visible = (s: string): number => {
  let n = 0
  for (const c of s) if (!/\s/.test(c)) n++
  return n
}

export function sectionText(doc: Document): SectionText {
  const runs: TextRun[] = []
  const silent: Array<[number, number]> = []
  let text = ''
  // text 是一路 += 拼出来的，V8 里它是一串还没合起来的片段；拼的途中每读它一次（slice、endsWith）就要整个合一遍，
  // 每段读一次就成了平方，整卷一个文件的书开书要好几秒。所以本段的字和最后一个字是不是换行另记，拼完之前不读 text
  let paraText = ''
  let endsWithNewline = false
  // 块级元素的边界先记着，等后面真有字了才补换行，这样开头、结尾和连着几个边界都不会多出换行
  let pendingBreak = false

  // 当前这一段（两个块级边界之间）的起点和字数，判断目录行用
  let para = { start: -1, chars: 0, linkChars: 0 }
  let prevPara: { start: number; text: string } | null = null
  let tocRun: { from: number; end: number; count: number } | null = null
  const toc: Array<[number, number]> = []
  const endRun = () => {
    if (tocRun && tocRun.count >= TOC_RUN) toc.push([tocRun.from, tocRun.end])
    tocRun = null
  }
  const flushPara = () => {
    if (para.chars > 0) {
      const own = paraText
      const n = para.chars
      const paged = tocRun !== null && n <= TOC_PAGED && /[0-9]\s*$/.test(own) && !/^[0-9\s]*$/.test(own)
      if ((n <= TOC_LINE && para.linkChars * 2 >= n && para.linkChars > 0) || paged) {
        if (!tocRun) {
          const word = prevPara !== null && TOC_WORDS.has(prevPara.text.replace(/\s+/g, '').toLowerCase())
          tocRun = { from: word ? prevPara!.start : para.start, end: text.length, count: 0 }
        }
        tocRun.end = text.length
        tocRun.count++
      } else {
        endRun()
      }
      prevPara = { start: para.start, text: own }
    }
    para = { start: -1, chars: 0, linkChars: 0 }
    paraText = ''
  }
  const newline = () => {
    pendingBreak = true
    flushPara()
  }
  const walk = (node: Node, quiet: boolean, link: boolean) => {
    if (node.nodeType === 3) {
      const t = node as Text
      if (t.data.length === 0 || isLayoutWhitespace(t)) return
      if (pendingBreak && text.length > 0 && !endsWithNewline) {
        text += '\n'
        endsWithNewline = true
      }
      pendingBreak = false
      if (para.start < 0) para.start = text.length
      const n = visible(t.data)
      para.chars += n
      if (link) para.linkChars += n
      runs.push({ node: t, start: text.length })
      if (quiet) {
        const last = silent[silent.length - 1]
        if (last && last[1] === text.length) last[1] += t.data.length
        else silent.push([text.length, text.length + t.data.length])
      }
      text += t.data
      paraText += t.data
      endsWithNewline = t.data.endsWith('\n')
      return
    }
    if (node.nodeType !== 1) return
    const el = node as Element
    const name = nameOf(el)
    if (IGNORED.has(name)) return
    if (name === 'br') {
      text += '\n'
      if (para.start >= 0) paraText += '\n'
      endsWithNewline = true
      pendingBreak = false
      return
    }
    const block = BLOCK.has(name)
    if (block) newline()
    const q = quiet || isSilent(el)
    const l = link || (name === 'a' && isInternalLink(el))
    for (let c = el.firstChild; c; c = c.nextSibling) walk(c, q, l)
    if (block) newline()
  }
  const body = doc.body ?? doc.documentElement
  if (body) walk(body, false, false)
  flushPara()
  endRun()
  return { text, runs, silent: union(silent, toc) }
}

// 两组 [start, end) 并起来，按 start 排好、重叠和相接的合成一段
function union(a: Array<[number, number]>, b: Array<[number, number]>): Array<[number, number]> {
  if (b.length === 0) return a
  const all = [...a, ...b].sort((x, y) => x[0] - y[0])
  const out: Array<[number, number]> = []
  for (const [s, e] of all) {
    const last = out[out.length - 1]
    if (last && s <= last[1]) last[1] = Math.max(last[1], e)
    else out.push([s, e])
  }
  return out
}

/** text 里的下标落在哪个文字节点的第几个字上；在补出来的换行上时，落到下一个节点的开头。 */
export function pointAt(st: SectionText, pos: number): { node: Text; offset: number } | null {
  const { runs } = st
  if (runs.length === 0) return null
  let lo = 0
  let hi = runs.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (runs[mid]!.start <= pos) lo = mid
    else hi = mid - 1
  }
  const run = runs[lo]!
  const len = run.node.data.length
  if (pos <= run.start + len) return { node: run.node, offset: Math.max(0, pos - run.start) }
  const next = runs[lo + 1]
  return next ? { node: next.node, offset: 0 } : { node: run.node, offset: len }
}

/** 一段 [start, end) 在网页里的 Range，给高亮用 */
export function rangeOf(doc: Document, st: SectionText, start: number, end: number): Range | null {
  const a = pointAt(st, start)
  const b = pointAt(st, end)
  if (!a || !b) return null
  const range = doc.createRange()
  range.setStart(a.node, a.offset)
  range.setEnd(b.node, b.offset)
  return range
}

// 文档顺序里的下一个节点；skipChildren 时跳过自己的子树
function nextNode(node: Node, skipChildren: boolean): Node | null {
  if (!skipChildren && node.firstChild) return node.firstChild
  for (let n: Node | null = node; n; n = n.parentNode) {
    if (n.nextSibling) return n.nextSibling
  }
  return null
}

/** 网页里的一个点（选区的起点、终点）在 text 里是第几个字 */
export function offsetOf(st: SectionText, node: Node, offset: number): number {
  const starts = new Map<Node, number>()
  for (const r of st.runs) starts.set(r.node, r.start)
  const here = starts.get(node)
  if (here !== undefined) return here + Math.min(Math.max(0, offset), (node as Text).data.length)
  // 落在元素上时 offset 是第几个子节点，点在那个子节点前面；落在不算数的文字节点上时，点在它后面。
  // 从那里按文档顺序往后找第一个算数的文字节点。
  const child = node.nodeType === 1 ? node.childNodes[offset] : undefined
  let n: Node | null = child ?? nextNode(node, true)
  for (; n; n = nextNode(n, false)) {
    const s = starts.get(n)
    if (s !== undefined) return s
  }
  return st.text.length
}
