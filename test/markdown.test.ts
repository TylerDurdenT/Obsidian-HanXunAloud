// SPDX-License-Identifier: AGPL-3.0-or-later
// 笔记的朗读稿：念出来的字对、每句的位置能对回原文（高亮靠它）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { noteScript } from '../src/script/markdown'

const said = (src: string) => noteScript(src).map((s) => s.text)

test('YAML、代码块、注释、脚注正文不念', () => {
  const src = '---\ntitle: 测试\ntags: [a]\n---\n# 标题\n正文第一句。\n```js\nconst a = 1\n```\n%% 自己看的 %%\n<!-- 也不念 -->\n最后一句。\n\n[^1]: 脚注正文不念\n'
  assert.deepEqual(said(src), ['标题', '正文第一句。', '最后一句。'])
})

test('标记的符号不念，里面的字念', () => {
  assert.deepEqual(said('- [ ] **加粗**和*斜体*、~~删掉~~、==高亮==、`npm test`。'), ['加粗和斜体、删掉、高亮、npm test。'])
  assert.deepEqual(said('> [!note]- 提示框的标题\n> 里面的话。'), ['提示框的标题', '里面的话。'])
  assert.deepEqual(said('1. 第一项\n2) 第二项'), ['第一项', '第二项'])
})

test('链接念字，嵌入、网址、标签、块 id、脚注号不念', () => {
  assert.deepEqual(said('见[[别的笔记#某节|这一篇]]和[[另一篇#小节]]。'), ['见这一篇和另一篇。'])
  assert.deepEqual(said('看[官网](https://example.com)，或者<https://example.org/a/b>。'), ['看官网，或者。'])
  assert.deepEqual(said('![[图.png]]\n文字#标签 不是标签，但是 #这个是 标签。 ^abc123'), ['文字#标签 不是标签，但是 标签。'])
  assert.deepEqual(said('结论[^1]成立。'), ['结论成立。'])
})

test('snake_case 里的下划线照念，贴着词边的不念', () => {
  assert.deepEqual(said('变量 snake_case 和 _斜体_ 。'), ['变量 snake_case 和 斜体 。'])
})

test('表格只念格子里的字', () => {
  assert.deepEqual(said('| 名字 | 说明 |\n| --- | :-: |\n| 埙 | 陶土 |'), ['名字 说明', '埙 陶土'])
})

test('每句的 start、end 落在原文里，原文这一段去掉标记就是念的字', () => {
  const src = '# 题目\n第一句话。Second sentence here. 第三句**加粗**！'
  const lines = noteScript(src)
  assert.deepEqual(lines.map((l) => src.slice(l.start, l.end)), ['题目', '第一句话。', 'Second sentence here.', '第三句**加粗**！'])
  assert.deepEqual(lines.map((l) => l.lang), ['zh', 'zh', 'en', 'zh'])
})

test('怪字符不崩', () => {
  const junk = '[[\n]]**`![(<!--%%---\n```\n$$\n\u0000\ud800|#^'
  for (let i = 0; i < 200; i++) {
    let s = ''
    for (let k = 0; k < 40; k++) s += junk[Math.floor(Math.random() * junk.length)]
    noteScript(s)
  }
})

test('保留图源注释的行仍跳过嵌入和链接地址', () => {
  assert.deepEqual(said('看![[图.png]]<!-- https://example.org/a.png -->和[说明](https://example.org)。').join(''), '看和说明。')
})

test('多行代码块的每一行都跳过，未闭合时跳到文末', () => {
  assert.deepEqual(said('正文。\n~~~js\na\nb\n~~~\n结尾。'), ['正文。', '结尾。'])
  assert.deepEqual(said('正文。\n~~~js\na\nb'), ['正文。'])
})

test('一个字后面跟着一长串分隔符号的笔记也能念，不卡死 Obsidian', () => {
  // 0.3.1 以前切句碰到这种行会一直转下去，整个 Obsidian 卡死，重开再点朗读照样卡（2026-12-21 作者报的）
  const lines = noteScript('前面一句。\n\n字' + '─'.repeat(400) + '\n\n后面一句。')
  assert.deepEqual(lines.map((l) => l.text).filter((t) => t.includes('句')), ['前面一句。', '后面一句。'])
})

test('几十万字的长笔记切句不慢', () => {
  const para = (i: number) => `## 第${i}节\n\n这是**很长的**笔记，有 [[链接|别名]] 和 [字](https://example.com/a)，还有 \`code\` 和 #标签 。English with *emphasis* here.\n\n- 列表 ==高亮==\n\n`
  const src = Array.from({ length: 3000 }, (_, i) => para(i)).join('')
  const t = performance.now()
  const lines = noteScript(src)
  const ms = performance.now() - t
  assert.ok(lines.length > 10000)
  assert.ok(ms < 3000, `切了 ${Math.round(ms)} 毫秒`)
})
