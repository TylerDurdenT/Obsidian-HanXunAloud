// SPDX-License-Identifier: AGPL-3.0-or-later
// 阅读视图里按字找念到的那句：从上一句往后找；渲染出来多了几个字（脚注上标）时找开头一截和结尾一截
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { find } from '../src/preview/highlight'

test('从上一句的结尾往后找，同样的话出现两次时挑后面那次', () => {
  const text = '你好。中间。你好。'
  assert.deepEqual(find(text, '你好。', 0), [0, 3])
  assert.deepEqual(find(text, '你好。', 3), [6, 9])
  assert.deepEqual(find(text, '你好。', 9), [0, 3])
})

test('渲染出来多了脚注号也找得到，太短的句子不硬找', () => {
  const text = '前面的话。这一句的结论1在这里成立并且很长。后面。'
  const needle = '这一句的结论在这里成立并且很长。'
  const got = find(text, needle, 0)
  assert.ok(got)
  assert.equal(text.slice(got[0], got[1]), '这一句的结论1在这里成立并且很长。')
  assert.equal(find(text, '不在这里', 0), null)
})
