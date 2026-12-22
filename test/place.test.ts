// SPDX-License-Identifier: AGPL-3.0-or-later
// 存 MP3 的文件夹：空的跟附件设置，./ 开头的在笔记旁边，别的从库的根算；重名的往后加数字
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freeName, mp3Folder, takenIn } from '../src/export/place'
import { readSettings } from '../src/settings'

test('文件夹怎么算', () => {
  assert.equal(mp3Folder('', '读书/笔记.md'), null)
  assert.equal(mp3Folder('  /  ', '读书/笔记.md'), null)
  assert.equal(mp3Folder('朗读/MP3/', '读书/笔记.md'), '朗读/MP3')
  assert.equal(mp3Folder('\\朗读\\\\MP3', '读书/笔记.md'), '朗读/MP3')
  assert.equal(mp3Folder('./听书', '读书/笔记.md'), '读书/听书')
  assert.equal(mp3Folder('./', '笔记.md'), '')
  assert.equal(mp3Folder('../外面', '读书/笔记.md'), null)
})

test('重名往后加数字', () => {
  const taken = new Set(['朗读/笔记.mp3', '朗读/笔记 1.mp3'])
  assert.equal(freeName('朗读', '笔记.mp3', (p) => taken.has(p)), '朗读/笔记 2.mp3')
  assert.equal(freeName('', '新的.mp3', () => false), '新的.mp3')
})

test('设置读回来：墨线默认毛笔、起伏默认 1（不要太活泼），认不得的换成默认', () => {
  const d = readSettings({})
  assert.deepEqual([d.inkForm, d.inkPace, d.mp3Folder], ['brush', 1, ''])
  const bad = readSettings({ inkForm: '火焰', inkPace: 9, mp3Folder: 3 })
  assert.deepEqual([bad.inkForm, bad.inkPace, bad.mp3Folder], ['brush', 5, ''])
})

test('同名不同大小写也算占用了：Windows、macOS 上是同一个文件', () => {
  assert.equal(freeName('音频', 'Foo.mp3', takenIn(['foo.mp3', 'foo 1.mp3'])), '音频/Foo 2.mp3')
})
