// SPDX-License-Identifier: AGPL-3.0-or-later
// 切句：把 sectionText 的一章文字切成朗读稿里的一句句。规则改了就把 SPLITTER 加一，
// 旧的朗读稿和按 (章, 句) 存的东西据此知道要重切。
import type { Sentence } from './types.js'
import type { SectionText } from './text.js'

export const SPLITTER = 4

/** 一句最长多少个 UTF-16 字。太长的句子合成慢、出错重来代价大，在逗号处再切。 */
export const MAX_SENTENCE = 200

// 句末标点，和跟在它后面的引号、括号。竖排的 PDF 里标点是竖排专用的那一套（︒︐﹂），pdf.js 原样给出来
const CJK_END = '。！？!?…︒︕︖'
const CLOSERS = '”’」』）)》〉"\'】﹂﹄︶︸︼︾'
const SOFT_BREAK = '，、,；;：:\u3000 ︐︑︔︓'
// 这些词后面的句点不算句末
const ABBR = new Set(['mr', 'mrs', 'ms', 'dr', 'st', 'prof', 'sr', 'jr', 'vs', 'etc', 'no', 'vol', 'p', 'pp', 'cf', 'e.g', 'i.e'])

// 网址，到最后一个字母、数字、斜杠这类字为止；末尾的「?」「.」是句子的，不算进来
const URL_IN_TEXT = /(?:https?:\/\/|\bwww\.)[!#-;=?-~]*[A-Za-z0-9/=&#_%+~-]/gi

// 比这还长的不当网址护着
const URL_MAX = 2000

const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c)
const isHigh = (code: number) => code >= 0xd800 && code <= 0xdbff
// 只有标点、符号、空白的不算一句
const hasWords = (s: string) => /[\p{L}\p{N}]/u.test(s)

// 句点是不是句末：后面是空白或结尾（可以隔着引号），前面不是缩写、不是单个大写字母（人名缩写）
function periodEnds(text: string, i: number): boolean {
  let j = i + 1
  while (j < text.length && CLOSERS.includes(text[j]!)) j++
  if (!isSpace(text[j])) return false
  const word = /([A-Za-z.]+)$/.exec(text.slice(Math.max(0, i - 12), i))?.[1] ?? ''
  if (ABBR.has(word.toLowerCase())) return false
  if (/^[A-Z]$/.test(word)) return false
  return true
}

/** [from, to) 里句子结束的位置（不含），按出现顺序 */
function ends(text: string, from: number, to: number): number[] {
  const out: number[] = []
  const urls = [...text.slice(from, to).matchAll(URL_IN_TEXT)].map(m => [from + m.index, from + m.index + m[0].length] as const)
  let u = 0
  let i = from
  while (i < to) {
    const c = text[i]!
    while (u < urls.length && urls[u]![1] <= i) u++
    if (u < urls.length && urls[u]![0] <= i) {
      // 网址里的「?」「!」不断句，断了后半截参数会单独念出来
      i = urls[u]![1]
    } else if (CJK_END.includes(c) || (c === '.' && periodEnds(text, i))) {
      let j = i + 1
      while (j < to && (CJK_END.includes(text[j]!) || text[j] === '.' || CLOSERS.includes(text[j]!))) j++
      out.push(j)
      i = j
    } else {
      i++
    }
  }
  return out
}

// 太长的一段在 MAX_SENTENCE 以内最后一个逗号、空格处切；没有就硬切，但不切开代理对
function cut(text: string, start: number, end: number): Array<[number, number]> {
  const out: Array<[number, number]> = []
  if (end - start <= MAX_SENTENCE) return [[start, end]]
  // 不在网址中间切：切开了前一句末尾念「https」，后一句把剩下的路径一个个字母念出来。整条留着送去合成时只念网站名，
  // 这一句长过上限也不怕。长得不像网址的（坏文件里的一大串）不管
  const urls = [...text.slice(start, end).matchAll(URL_IN_TEXT)].filter(m => m[0].length <= URL_MAX)
    .map(m => [start + m.index, start + m.index + m[0].length] as const)
  const inUrl = (k: number) => urls.find(([a, b]) => a < k && k < b)
  let s = start
  while (end - s > MAX_SENTENCE) {
    let at = -1
    for (let k = s + MAX_SENTENCE; k > s + MAX_SENTENCE / 4; k--) {
      if (SOFT_BREAK.includes(text[k - 1]!) && inUrl(k) === undefined) {
        at = k
        break
      }
    }
    if (at < 0) {
      at = s + MAX_SENTENCE
      if (isHigh(text.charCodeAt(at - 1))) at--
      const u = inUrl(at)
      if (u !== undefined) at = hasWords(text.slice(s, u[0])) ? u[0] : u[1]
      if (at === end) break
    }
    // 剩下的尾巴要是只有标点，会被当成空句扔掉，那就把切点往前挪，让尾巴带上几个字。
    // 尾巴比前半还长（一个字后面一长串分隔线）就挪不动了，剩下的整个算一句；不这样切点会挪到这句开头前面，一直往回转
    if (!hasWords(text.slice(at, end))) {
      at -= end - at
      if (isHigh(text.charCodeAt(at - 1))) at--
      at = inUrl(at)?.[0] ?? at
      if (at <= s) break
    }
    out.push([s, at])
    s = at
  }
  out.push([s, end])
  return out
}

// [start, end) 里要念出来的字：去掉 silent 的部分，空白并成一个空格
function spoken(st: SectionText, start: number, end: number): string {
  let out = ''
  let pos = start
  // silent 按 start 排好、互不重叠，二分找到第一段 b > start 的，不每句从头走一遍（长笔记几万段时整篇切句要十几秒）
  const silent = st.silent
  let lo = 0
  let hi = silent.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (silent[mid]![1] <= start) lo = mid + 1
    else hi = mid
  }
  for (let i = lo; i < silent.length; i++) {
    const [a, b] = silent[i]!
    if (b <= pos) continue
    if (a >= end) break
    if (a > pos) out += st.text.slice(pos, a)
    pos = Math.max(pos, b)
  }
  if (pos < end) out += st.text.slice(pos, end)
  return out.replace(/\s+/g, ' ').trim()
}

export function splitSentences(st: SectionText): Sentence[] {
  const { text } = st
  const out: Sentence[] = []
  // 第几段：有字念出来的一行算一段，空行、只有标点的行不算
  let para = 0
  const push = (a: number, b: number) => {
    while (a < b && isSpace(text[a])) a++
    while (b > a && isSpace(text[b - 1])) b--
    if (a >= b) return
    for (const [s, e] of cut(text, a, b)) {
      const say = spoken(st, s, e)
      if (hasWords(say)) out.push({ n: out.length, start: s, end: e, text: say, para })
    }
  }
  // 换行是硬边界：标题、段落各自成句
  let lineStart = 0
  while (lineStart <= text.length) {
    let lineEnd = text.indexOf('\n', lineStart)
    if (lineEnd < 0) lineEnd = text.length
    let s = lineStart
    for (const e of ends(text, lineStart, lineEnd)) {
      push(s, e)
      s = e
    }
    push(s, lineEnd)
    if (out.length > 0 && out[out.length - 1]!.para === para) para++
    lineStart = lineEnd + 1
  }
  return out
}
