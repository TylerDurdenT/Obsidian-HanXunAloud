// SPDX-License-Identifier: AGPL-3.0-or-later
// 「记」把一句标成 ==高亮==：两头的标记不能被劈开，劈得开的往两边吃进来，吃不进来的就不记
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { markRange } from '../src/script/mark'

const wrap = (text: string, a: number, b: number) => {
  const r = markRange(text, a, b)
  return r ? `${text.slice(0, r[0])}==${text.slice(r[0], r[1])}==${text.slice(r[1])}` : null
}
const at = (text: string, part: string) => [text.indexOf(part), text.indexOf(part) + part.length] as const

test('平常的一句：直接两头加 ==', () => {
  const t = '第一句。第二句话。'
  assert.equal(wrap(t, ...at(t, '第二句话。')), '第一句。==第二句话。==')
})

test('句子两头贴着加粗、链接：成对的照样标，劈不开的往两边吃，吃不进来的不记', () => {
  const t = '前面。**加粗的一整句。**后面。'
  assert.equal(wrap(t, ...at(t, '加粗的一整句。')), '前面。**==加粗的一整句。==**后面。')
  const l = '见[[笔记|这一篇]]。'
  assert.equal(wrap(l, 0, l.length), '==见[[笔记|这一篇]]。==')
  assert.equal(markRange(l, ...at(l, '这一篇]]。')), null)
  const b = '一句**加粗的半句。后半**在下一句。'
  assert.equal(markRange(b, ...at(b, '一句**加粗的半句。')), null)
  const m = '看[官网](https://a.com)就懂。'
  assert.equal(wrap(m, ...at(m, '官网](https://a.com)就懂。')), '看==[官网](https://a.com)就懂。==')
})

test('已经高亮过的、跨行的不记', () => {
  const t = '==已经记过。=='
  assert.equal(markRange(t, 2, t.length - 2), null)
  const n = '第一行\n第二行'
  assert.equal(markRange(n, 0, n.length), null)
})
