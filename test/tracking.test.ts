// SPDX-License-Identifier: AGPL-3.0-or-later
// 念着的时候笔记被改了，后面的句子标在哪、「记」插在哪
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, TransactionSpec } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { beginTracking, highlightExtension, keepTracking, mapRange } from '../src/editor/highlight'
import { markRange } from '../src/script/mark'

const extensions = highlightExtension().extensions
/** 只有 state 和 dispatch 的假编辑器：这几个函数只用这两样 */
function editor(doc: string) {
  const v = {
    state: EditorState.create({ doc, extensions }),
    dispatch(tr: TransactionSpec) { v.state = v.state.update(tr).state },
    /** Obsidian 在同一个标签页里换一篇笔记：整个状态换新的 */
    load(text: string) { v.state = EditorState.create({ doc: text, extensions }) },
  }
  return v as typeof v & EditorView
}
const src = '第一句。第二句。第三句。'
const third = (v: EditorView) => v.state.sliceDoc(...mapRange(v, 8, 12))

test('念着时在前面加了字，后面的句子跟着挪', () => {
  const v = editor(src)
  beginTracking(v)
  v.dispatch({ changes: { from: 0, insert: '加的字。' } })
  keepTracking(v, src)
  assert.equal(third(v), '第三句。')
})

test('加了字以后切到别的笔记再切回来，位置还对得上', () => {
  // 以前切走时攒的改动丢了，回来按老位置标，点「记」会把 == 插进别的句子中间
  const v = editor(src)
  beginTracking(v)
  v.dispatch({ changes: { from: 0, insert: '加的字。' } })
  const now = v.state.doc.toString()
  v.load('别的笔记')
  v.load(now)
  keepTracking(v, src)
  assert.equal(third(v), '第三句。')
  v.load('第一句。第二句改了。')
  keepTracking(v, src)
  assert.equal(markRange(v.state.doc.toString(), ...mapRange(v, 8, 12)), null, '那句没了就不记')
})
