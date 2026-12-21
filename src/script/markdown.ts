// SPDX-License-Identifier: AGPL-3.0-or-later
// 一篇笔记的朗读稿。不另做一份「去掉标记的纯文字」，而是拿笔记的原文当 sectionText 的 text，把不该念的标记记成 silent，
// 交给汉埙Reader 的切句（contracts/src/sentences.ts）。这样每句的 start、end 就是编辑器里的位置，高亮、从光标处读、
// 点一句跳过去都不用再对一遍下标：「决定读哪句」和「高亮哪段」用的是同一把尺子，和汉埙Reader 的规矩一样。
//
// 跳过的：开头的 YAML、代码块、数学块、注释（%% %% 和 <!-- -->）、嵌入（![[ ]]、![]( )）、链接的地址、网址、脚注号和脚注正文、
// 标签、块 id、HTML 标签，和标题、引用、列表、任务、表格、加粗斜体删除线高亮这些符号本身。
// 念的：符号里面的字、[[笔记|别名]] 的别名（没有别名念笔记名，不念 # 后面的标题）、[字](地址) 的字、行内代码里的字。
import type { SectionText } from '../../vendor/hanxunreader/contracts/src/text'
import type { Sentence } from '../../vendor/hanxunreader/contracts/src/types'
import { splitSentences } from '../../vendor/hanxunreader/contracts/src/sentences'
import { speechLangAmong } from '../../vendor/hanxunreader/contracts/src/lang'

type Range = [number, number]

/** 把一段笔记原文切成 text + silent（silent 按 start 排好、互不重叠） */
export function noteSection(src: string): SectionText {
  const silent: Range[] = []
  const hush = (a: number, b: number) => {
    if (b > a) silent.push([a, b])
  }

  // 整块跳过的：先找出来，后面按行处理时跳过这些范围
  const blocks: Range[] = []
  const fm = /^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(src)
  if (fm) blocks.push([0, fm[0].length])
  const blockRes = [
    /^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\1[ \t]*\r?$|(?![\s\S]))/gm, // 代码块，没收尾的到文末
    /^[ \t]*\$\$[\s\S]*?\$\$[ \t]*$/gm, // 数学块
    /%%[\s\S]*?(?:%%|$)/g, // Obsidian 注释
    /<!--[\s\S]*?(?:-->|$)/g, // HTML 注释
    /^\[\^[^\]\n]+\]:.*(?:\n(?:[ \t]{2,}|\t).*)*/gm, // 脚注正文（和缩进的续行）
  ]
  for (const re of blockRes) {
    for (const m of src.matchAll(re)) {
      if (m.index !== undefined && !inside(blocks, m.index)) blocks.push([m.index, m.index + m[0].length])
    }
  }
  // 用等长空白遮住注释等静默块，保留同一行其他标记的原文偏移。
  const parts: string[] = []
  let cursor = 0
  for (const [a, b] of merge(blocks)) {
    hush(a, b)
    parts.push(src.slice(cursor, a), src.slice(a, b).replace(/[^\r\n]/g, ' '))
    cursor = b
  }
  parts.push(src.slice(cursor))
  const visible = parts.join('')

  let lineStart = 0
  while (lineStart <= src.length) {
    let lineEnd = src.indexOf('\n', lineStart)
    if (lineEnd < 0) lineEnd = src.length
    line(visible, lineStart, lineEnd, hush)
    lineStart = lineEnd + 1
  }
  return { text: src, runs: [], silent: merge(silent) }
}

function inside(ranges: Range[], at: number): boolean {
  return ranges.some(([a, b]) => at >= a && at < b)
}

function merge(ranges: Range[]): Range[] {
  ranges.sort((x, y) => x[0] - y[0] || x[1] - y[1])
  const out: Range[] = []
  for (const r of ranges) {
    const last = out[out.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else out.push([r[0], r[1]])
  }
  return out
}

/** 一行里的标记 */
function line(src: string, start: number, end: number, hush: (a: number, b: number) => void): void {
  const s = src.slice(start, end)
  // 整行都不念的：分隔线、表格的对齐行
  if (/^[ \t]*([-*_])([ \t]*\1){2,}[ \t]*\r?$/.test(s) || /^[ \t]*\|?[ \t]*:?-{2,}:?[ \t]*(\|[ \t]*:?-{2,}:?[ \t]*)*\|?[ \t]*\r?$/.test(s)) {
    hush(start, end)
    return
  }
  // 行首：引用和提示框的 >、标题的 #、列表号、任务框、提示框的 [!note]-
  const lead = /^([ \t]*(?:>[ \t]?)*)(#{1,6}[ \t]+)?((?:[-*+]|\d+[.)])[ \t]+)?(\[[ xX\-/>!?*]\][ \t]+)?(\[![^\]\n]*\][-+]?[ \t]*)?/.exec(s)
  if (lead) hush(start, start + lead[0].length)
  const at = (re: RegExp, f: (m: RegExpExecArray, a: number) => void) => {
    re.lastIndex = 0
    for (let m = re.exec(s); m; m = re.exec(s)) {
      f(m, start + m.index)
      if (m[0].length === 0) re.lastIndex++
    }
  }
  // 行内代码：念里面的字，不念反引号
  const code: Range[] = []
  at(/(`+)([^`\n]|[^`\n][\s\S]*?[^`\n])\1(?!`)/g, (m, a) => {
    code.push([a, a + m[0].length])
    hush(a, a + m[1].length)
    hush(a + m[0].length - m[1].length, a + m[0].length)
  })
  const inCode = (a: number) => inside(code, a)
  const outside = (f: (m: RegExpExecArray, a: number) => void) => (m: RegExpExecArray, a: number) => {
    if (!inCode(a)) f(m, a)
  }
  // 嵌入和图片整个不念
  at(/!\[\[[^\]\n]*\]\]|!\[[^\]\n]*\]\([^)\n]*\)/g, outside((m, a) => hush(a, a + m[0].length)))
  // [[笔记#标题|别名]]：有别名念别名，没有念笔记名
  at(/(?<!!)\[\[([^\]|\n]*)(\|[^\]\n]*)?\]\]/g, outside((m, a) => {
    const target = m[1]
    const end = a + m[0].length
    if (m[2] !== undefined) {
      hush(a, a + 2 + target.length + 1) // [[笔记|
    } else {
      hush(a, a + 2)
      const cut = target.search(/[#^]/)
      if (cut >= 0) hush(a + 2 + cut, a + 2 + target.length)
    }
    hush(end - 2, end)
  }))
  // [字](地址)：念字
  at(/(?<![!\]])\[([^\]\n]*)\]\(([^)\n]*)\)/g, outside((m, a) => {
    hush(a, a + 1)
    hush(a + 1 + m[1].length, a + m[0].length)
  }))
  // 网址、脚注号、标签、块 id、HTML 标签
  at(/<?https?:\/\/[^\s<>)\]]+>?/g, outside((m, a) => hush(a, a + m[0].length)))
  at(/\[\^[^\]\n]+\]/g, outside((m, a) => hush(a, a + m[0].length)))
  at(/(?<=^|[\s(（，。,])#[\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*/gu, outside((m, a) => hush(a, a + m[0].length)))
  at(/[ \t]\^[A-Za-z0-9-]+[ \t]*\r?$/g, (m, a) => hush(a, a + m[0].length))
  at(/<\/?[A-Za-z][^<>\n]*>/g, outside((m, a) => hush(a, a + m[0].length)))
  // 加粗、斜体、删除线、高亮的符号；下划线只算贴着词边的，snake_case 里的不动
  at(/\*+|~~|==|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, outside((m, a) => hush(a, a + m[0].length)))
  // 表格的竖线
  if (/^[ \t]*\|/.test(s)) at(/\|/g, outside((m, a) => hush(a, a + 1)))
}

/** 一句朗读稿：切句的结果加上这句是什么语言 */
export type Line = Sentence & { lang: string }

/** 笔记原文的朗读稿 */
export function noteScript(src: string): Line[] {
  const st = noteSection(src)
  return splitSentences(st).map((s) => {
    const [start, end] = tighten(st, s.start, s.end)
    return { ...s, start, end, lang: speechLangAmong(s.text) }
  })
}

/** 一句两头的标记（标题的 #、列表号、链接的括号）和空白不算在高亮里 */
function tighten(st: SectionText, start: number, end: number): [number, number] {
  const quiet = (i: number) => /\s/.test(st.text[i]) || inSilent(st.silent, i)
  while (start < end && quiet(start)) start++
  while (end > start && quiet(end - 1)) end--
  return [start, end]
}

/** i 在不在 silent 里。silent 排好、互不重叠，二分；长笔记有几万段，每个字都从头找一遍要好几秒 */
function inSilent(silent: Range[], i: number): boolean {
  let lo = 0
  let hi = silent.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (silent[mid][1] <= i) lo = mid + 1
    else hi = mid
  }
  return lo < silent.length && silent[lo][0] <= i
}
