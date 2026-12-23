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

test('行内代码里的 %% 和 <!-- 不是注释，后面照样念', () => {
  // 以前从这里到笔记末尾整段都当成注释，悄悄不念了
  assert.deepEqual(said('用 `%%time` 计时。\n\n后一句。'), ['用 %%time 计时。', '后一句。'])
  assert.equal(said('写 `<!--` 开头。\n\n后一句。').at(-1), '后一句。')
})

test('代码块里的 %% 不和外面的注释配对：注释不念，后面的正文照念', () => {
  assert.deepEqual(said('```mermaid\n%% 说明\ngraph\n```\n正文一。\n%%藏起来的%%\n正文二。'), ['正文一。', '正文二。'])
})

test('提示框、引用、列表里的代码块也不念，出了引用就接着念', () => {
  assert.deepEqual(said('> [!note] 标题\n> 说明。\n> ```js\n> const a = 1\n> ```\n> 结尾。\n\n正文。'), ['标题', '说明。', '结尾。', '正文。'])
  assert.deepEqual(said('- ```js\n  const a = 1\n  ```\n- 第二项'), ['第二项'])
  assert.deepEqual(said('> ```js\n> 没收尾\n\n正文。'), ['正文。'])
})

test('代码块收尾的反引号比开头多也算收尾；空的 YAML 不吃掉正文', () => {
  assert.deepEqual(said('```js\nx1\n````\n正文。'), ['正文。'])
  assert.deepEqual(said('````md\n```js\nx1\n```\n````\n正文。'), ['正文。'])
  assert.deepEqual(said('---\n---\n正文一。\n\n---\n正文二。'), ['正文一。', '正文二。'])
})

test('只有数字、编号的一句没有自己的语言，跟着上一句的语言念（开头的跟下一句）', () => {
  // 以前一律当英文：中文笔记里单独一行「2026」用英文音色念，「①」英文音色念不出来，Edge 什么声音都不给
  const langs = (src: string) => noteScript(src).map((l) => l.lang)
  assert.deepEqual(langs('第一句。\n①\n2026\nHello there.\n42'), ['zh', 'zh', 'zh', 'en', 'en'])
  assert.deepEqual(langs('2026\n今年的事。'), ['zh', 'zh'])
  assert.deepEqual(langs('42'), ['en'])
})

test('很多注释、公式记号、反引号的长笔记不卡', () => {
  for (const src of ['%%a%% 字。\n'.repeat(20000), '$$ a\n'.repeat(20000), Array.from({ length: 500 }, (_, i) => '`'.repeat(i + 1)).join('a')]) {
    const t = performance.now()
    noteScript(src)
    const ms = performance.now() - t
    assert.ok(ms < 1500, `${src.slice(0, 8)}：${Math.round(ms)} 毫秒`)
  }
})

test('转义用的反斜线不念（剪藏来的填空是一串 \\_），路径里的、行内代码里的照念', () => {
  const say = (t: string) => noteScript(t).map((l) => l.text)
  assert.deepEqual(say('姓名：\\_\\_\\_\\_\\_\\_ 日期'), ['姓名： 日期'])
  assert.deepEqual(say('第3\\-5页'), ['第3-5页'])
  assert.deepEqual(say('在 C:\\Users 里，写成 `a\\_b`'), ['在 C:\\Users 里，写成 a\\_b'])
})
