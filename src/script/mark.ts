// SPDX-License-Identifier: AGPL-3.0-or-later
// 听的时候点「记」：把正在念的这句和前一句标成 Obsidian 的高亮（==……==），和汉埙阅读一样连前一句一起记，
// 因为意识到「这句有意思」时，朗读往往已经念到下一句了。
// 一句两头的标记（加粗的星号、链接的方括号）不能被高亮符号劈开，不然那句的格式就坏了：先看这一段里成对的符号
// 是不是成对，不成对就往两边把挨着的标记吃进来再看；还不行（比如一句话跨着一个没闭合的链接）就不记，不硬改。
// 已经高亮过的（两头已经是 ==）不再记。跨行的也不记：一个高亮不能跨段落。

/** text 里 [a, b) 这一段加上 == 以后格式不坏的范围；不该记、记不了的给 null */
export function markRange(text: string, a: number, b: number): [number, number] | null {
  while (a < b && /\s/.test(text[a])) a++
  while (b > a && /\s/.test(text[b - 1])) b--
  // 只剩标点的（那句被改没了）不记
  if (a >= b || !/[\p{L}\p{N}]/u.test(text.slice(a, b))) return null
  for (let step = 0; step < 4; step++) {
    const s = text.slice(a, b)
    if (s.includes('\n')) return null
    if (text.slice(a - 2, a) === '==' && text.slice(b, b + 2) === '==') return null
    if (balanced(s)) return s.includes('==') ? null : [a, b]
    // 往两边吃一层挨着的标记：前面的 * _ ~ [ ，后面的 * _ ~ ] 和链接的 (地址)
    let na = a
    while (na > 0 && '*_~['.includes(text[na - 1])) na--
    let nb = b
    while (nb < text.length && '*_~]'.includes(text[nb])) nb++
    if (text[nb] === '(' && text[nb - 1] === ']') {
      const close = text.indexOf(')', nb)
      if (close > 0 && !text.slice(nb, close).includes('\n')) nb = close + 1
    }
    if (na === a && nb === b) return null
    a = na
    b = nb
  }
  return null
}

export interface MarkChange {
  from: number
  to: number
  insert: string
}

/**
 * 把几段（markRange 给的，按先后）标成高亮要改哪几处。挨着的两句合成一段，不留「====」；
 * before 是第一段前面那句上回也是「记」标的：把它收尾的 == 挪到这一段后面，接成一段
 */
export function markChanges(text: string, spans: Array<[number, number]>, before: boolean): MarkChange[] {
  const runs: Array<[number, number]> = []
  for (const [a, b] of spans) {
    const last = runs[runs.length - 1]
    if (last && a <= last[1]) last[1] = Math.max(last[1], b)
    else runs.push([a, b])
  }
  return runs.flatMap(([a, b], i) => [
    i === 0 && before && text.slice(a - 2, a) === '==' ? { from: a - 2, to: a, insert: '' } : { from: a, to: a, insert: '==' },
    { from: b, to: b, insert: '==' },
  ])
}

/** 方括号、圆括号、反引号、成对的 ** 和 ~~ 都成对 */
function balanced(s: string): boolean {
  const count = (re: RegExp) => (s.match(re) ?? []).length
  if (count(/\[/g) !== count(/\]/g) || count(/\(/g) !== count(/\)/g)) return false
  if (count(/`/g) % 2 !== 0 || count(/\*\*/g) % 2 !== 0 || count(/~~/g) % 2 !== 0) return false
  // 链接的方括号要在圆括号前面：]( 之前得有 [
  const close = s.indexOf(']')
  const open = s.indexOf('[')
  return close < 0 || (open >= 0 && open < close)
}
