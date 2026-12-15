// SPDX-License-Identifier: AGPL-3.0-or-later
// 认书，分两层（为什么见 docs/adr/0003-book-identity.md）。
//
// 「这个文件」用文件内容的 SHA-256 认。「这部作品」靠 OPF 里的几条线索去比：书名、作者、语言、dc:source、
// 是不是秦简译校的译本。比出来只用来决定问不问用户「这是不是你之前读的那本」，从不自动合并，
// 因为同名的不同版本、原书和译本都长得像。dc:identifier 只当一条弱线索：秦简OCR 每次导出都随机换一个，
// 秦简译校的译本又原样留着原书的。

/**
 * 文件的身份：内容 SHA-256 的十六进制前 32 位（128 位，几辈子也撞不上）。
 * 鸿蒙壳导入时用系统的哈希边读边算，大文件不必整个读进内存，结果必须和这里一样，
 * 对照用 contracts/samples/identity/file-id.json。
 */
export async function fileId(bytes: BufferSource): Promise<string> {
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes))
  let hex = ''
  for (const b of digest.subarray(0, 16)) hex += b.toString(16).padStart(2, '0')
  return hex
}

/** 从一本书里取出来、拿去和别的书比的线索。取不到的留空。 */
export interface WorkClues {
  title: string
  creators: string[]
  /** dc:language 原样，常常不准（Calibre 常把中文书写成 en） */
  language: string
  /** dc:source：秦简OCR 写的是识别时的 PDF 文件名 */
  source: string
  /** dc:identifier，弱线索 */
  identifier: string
  /** 秦简译校写的 qinjian:translation（老版本叫 buqiu:translation）里的方向，比如 en → zh-Hans；不是它做的书为 null */
  translation: { from: string; to: string } | null
}

/** 是不是形状对的线索（同步文件和导入时网页交来的都用它查） */
export function isWorkClues(x: unknown): x is WorkClues {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return false
  const c = x as Record<string, unknown>
  const t = c.translation as Record<string, unknown> | null | undefined
  const isStr = (v: unknown): v is string => typeof v === 'string'
  return isStr(c.title) && Array.isArray(c.creators) && c.creators.every(isStr) && isStr(c.language) && isStr(c.source) &&
    isStr(c.identifier) && (t === null || (typeof t === 'object' && t !== undefined && !Array.isArray(t) && isStr(t.from) && isStr(t.to)))
}

const TRANSLATION_META = ['qinjian:translation', 'buqiu:translation']

// 不带前缀的元素名。浏览器的 XML 解析认命名空间，localName 是 title；有的解析器给的是 dc:title。
const bare = (el: Element): string => {
  const n = (el.localName ?? el.nodeName).toLowerCase()
  const i = n.lastIndexOf(':')
  return i >= 0 ? n.slice(i + 1) : n
}

/**
 * 从解析好的 OPF 里取线索。OPF 坏了、缺字段、元素嵌得很深，都不抛错，取不到就留空。
 * 不递归，按文档顺序一个个往后走，免得怪书的嵌套把栈撑爆。
 */
export function workClues(opf: Document): WorkClues {
  const clues: WorkClues = { title: '', creators: [], language: '', source: '', identifier: '', translation: null }
  const root = opf.documentElement
  if (!root) return clues
  const uid = root.getAttribute('unique-identifier') ?? ''
  let firstId = ''
  let uniqueId = ''
  for (let n: Node | null = root; n; n = next(n, root)) {
    if (n.nodeType !== 1) continue
    const el = n as Element
    const name = bare(el)
    const value = (): string => (el.textContent ?? '').replace(/\s+/g, ' ').trim()
    if (name === 'title' && !clues.title) clues.title = value()
    else if (name === 'creator') {
      const v = value()
      if (v) clues.creators.push(v)
    } else if (name === 'language' && !clues.language) clues.language = value()
    else if (name === 'source' && !clues.source) clues.source = value()
    else if (name === 'identifier') {
      const v = value()
      if (!firstId) firstId = v
      if (uid && el.getAttribute('id') === uid) uniqueId = v
    } else if (name === 'meta' && TRANSLATION_META.includes(el.getAttribute('name') ?? '')) {
      clues.translation = direction(el.getAttribute('content') ?? '')
    }
  }
  clues.identifier = uniqueId || firstId
  return clues
}

function next(node: Node, root: Node): Node | null {
  if (node.firstChild) return node.firstChild
  for (let n: Node | null = node; n && n !== root; n = n.parentNode) {
    if (n.nextSibling) return n.nextSibling
  }
  return null
}

// 秦简译校的元数据一行是「秦简 <版本> | <模型> | <原文语言> → <译文语言> | <日期>」，认不出方向时两边留空
function direction(content: string): { from: string; to: string } {
  for (const part of content.split('|')) {
    const m = /^\s*(\S+)\s*→\s*(\S+)\s*$/.exec(part)
    if (m) return { from: m[1]!, to: m[2]! }
  }
  return { from: '', to: '' }
}

/** 两本书像不像同一部作品。likely 和 maybe 都去问用户，likely 排在前面；no 不问。 */
export type Likeness = 'likely' | 'maybe' | 'no'

// 比书名、作者用的写法：全角半角、大小写、空白和标点都不算
const norm = (s: string): string => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
// 语言只比主标签：zh-Hans 和 zh 算一样
const primary = (lang: string): string => lang.trim().toLowerCase().split(/[-_]/)[0] ?? ''

// 译到哪种语言。原文和译文是同一种语言（秦简译校「只统一译名」做的书），正文还是原来那个译本，不算译本。
function translatedTo(c: WorkClues): string | null {
  if (!c.translation) return null
  const from = primary(c.translation.from)
  const to = primary(c.translation.to)
  if (from && from === to) return null
  return to || '?'
}

export function sameWork(a: WorkClues, b: WorkClues): Likeness {
  // 原书和译本、译成不同语言的两个译本，再像也不是同一部：进度和笔记的位置对不上
  if (translatedTo(a) !== translatedTo(b)) return 'no'

  const titleA = norm(a.title)
  const sameTitle = titleA !== '' && titleA === norm(b.title)
  const sameSource = norm(a.source) !== '' && norm(a.source) === norm(b.source)
  const ca = new Set(a.creators.map(norm).filter(Boolean))
  const cb = b.creators.map(norm).filter(Boolean)
  const authorsKnown = ca.size > 0 && cb.length > 0
  const sharedAuthor = cb.some(x => ca.has(x))
  const la = primary(a.language)
  const lb = primary(b.language)
  const langDiffers = la !== '' && lb !== '' && la !== lb

  // 作者两边都有、一个也对不上：同名的另一本书
  if (authorsKnown && !sharedAuthor) return 'no'

  let likely = false
  if (sameTitle && sharedAuthor) likely = true
  // 从同一个 PDF 重新识别的，书名可能改过
  else if (sameSource && (sameTitle || sharedAuthor)) likely = true

  if (likely) return langDiffers ? 'maybe' : 'likely'
  if (sameTitle || sameSource) return 'maybe'
  if (a.identifier !== '' && a.identifier === b.identifier) return 'maybe'
  return 'no'
}
