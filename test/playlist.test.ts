// SPDX-License-Identifier: AGPL-3.0-or-later
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addNotes, chapterStarts, DEFAULT_PLAYLIST, deletePath, moveItem, nextChapter, previousChapter, readPlaylist, removeAt, renamePath, sortNotes } from '../src/playlist/playlist'
import { noteScript } from '../src/script/markdown'

const fresh = () => readPlaylist({ ...DEFAULT_PLAYLIST, items: [] })
const note = (path: string, ctime: number, mtime = ctime) => ({ path, basename: path.split('/').pop()!.replace(/\.md$/, ''), stat: { ctime, mtime } })

test('文件夹里的笔记按创建时间、修改时间、文件名排，文件名按自然顺序', () => {
  const files = [note('鲁迅/第10章.md', 3, 1), note('鲁迅/第2章.md', 1, 3), note('鲁迅/序.md', 2, 2)]
  assert.deepEqual(sortNotes(files, 'ctime', false), ['鲁迅/第2章.md', '鲁迅/序.md', '鲁迅/第10章.md'])
  assert.deepEqual(sortNotes(files, 'ctime', true), ['鲁迅/第10章.md', '鲁迅/序.md', '鲁迅/第2章.md'])
  assert.deepEqual(sortNotes(files, 'mtime', false), ['鲁迅/第10章.md', '鲁迅/序.md', '鲁迅/第2章.md'])
  assert.deepEqual(sortNotes(files, 'name', false), ['鲁迅/第2章.md', '鲁迅/第10章.md', '鲁迅/序.md'])
})

test('加进列表不重复，替换会清掉原来的；删、挪时正在念的那篇跟着走', () => {
  const list = fresh()
  assert.equal(addNotes(list, ['a.md', 'b.md', 'a.md'], 'append'), 2)
  assert.equal(addNotes(list, ['b.md', 'c.md', 'd.md'], 'append'), 2)
  assert.deepEqual(list.items, ['a.md', 'b.md', 'c.md', 'd.md'])
  list.index = 2
  moveItem(list, 2, 0)
  assert.deepEqual(list.items, ['c.md', 'a.md', 'b.md', 'd.md'])
  assert.equal(list.index, 0)
  moveItem(list, 3, 0)
  assert.equal(list.index, 1)
  removeAt(list, 0)
  assert.equal(list.index, 0)
  assert.equal(list.items[list.index], 'c.md')
  removeAt(list, 0)
  assert.equal(list.index, -1)
  addNotes(list, ['x.md'], 'replace')
  assert.deepEqual(list.items, ['x.md'])
})

test('库里改名、挪文件夹、删掉时，列表跟着改', () => {
  const list = fresh()
  addNotes(list, ['作者/甲.md', '作者/乙.md', '别处.md'], 'append')
  list.index = 1
  assert.ok(renamePath(list, '作者', '作家'))
  assert.deepEqual(list.items, ['作家/甲.md', '作家/乙.md', '别处.md'])
  assert.ok(renamePath(list, '别处.md', '这里.md'))
  assert.ok(deletePath(list, '作家/甲.md'))
  assert.equal(list.items[list.index], '作家/乙.md')
  assert.ok(deletePath(list, '作家'))
  assert.deepEqual(list.items, ['这里.md'])
  assert.equal(list.index, -1)
})

test('data.json 里坏掉的列表读成空的，下标越界的当没开始', () => {
  assert.deepEqual(readPlaylist(undefined).items, [])
  const r = readPlaylist({ items: ['a.md', 3, ''], index: 5, sort: 'nope', desc: true })
  assert.deepEqual(r.items, ['a.md'])
  assert.equal(r.index, -1)
  assert.equal(r.sort, 'ctime')
  assert.equal(r.desc, true)
  assert.equal(r.recursive, true)
})

test('章是最大的两级标题，代码块和 YAML 里的 # 不算', () => {
  const text = '---\ntitle: # 不是标题\n---\n# 书名\n序言。\n## 第一章\n一。\n### 小节\n细。\n```\n# 代码\n```\n## 第二章\n二。\n'
  const starts = chapterStarts(text)
  assert.deepEqual(starts.map((s) => text.slice(s, text.indexOf('\n', s))), ['# 书名', '## 第一章', '## 第二章'])
  assert.deepEqual(chapterStarts('没有标题。'), [])
})

test('下一章、上一章：跳到那一章的标题那句；这一章念了两句以上，上一章先回到这一章开头', () => {
  const text = '## 第一章\n一甲。一乙。一丙。\n## 第二章\n二甲。二乙。\n'
  const lines = noteScript(text)
  const starts = chapterStarts(text)
  const at = (s: string) => lines.findIndex((l) => l.text.includes(s))
  assert.equal(nextChapter(lines, starts, at('一乙')), at('第二章'))
  assert.equal(nextChapter(lines, starts, at('二甲')), null)
  assert.equal(previousChapter(lines, starts, at('二乙')), at('第二章'))
  assert.equal(previousChapter(lines, starts, at('二甲')), at('第一章'))
  assert.equal(previousChapter(lines, starts, at('一丙')), at('第一章'))
})
