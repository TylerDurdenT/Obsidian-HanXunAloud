// SPDX-License-Identifier: AGPL-3.0-or-later
// 作者 2026-11-17 定的两条，守住别退回去：
// 念的时候不自己把笔记滚到念到的那句（很多人一边听上面、一边在下面看和写），要看点「定位」；
// 墨线跟着声音变粗变细时不往 body 上设 CSS 变量（整个窗口每帧重算样式，长笔记里卡，量过：一帧 24 毫秒对 16 毫秒）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
/** 源码里某个函数（方法）的那一段：从签名到下一个同样缩进的右花括号 */
function body(src: string, signature: string): string {
  const at = src.indexOf(signature)
  assert.ok(at >= 0, signature)
  const indent = src.slice(src.lastIndexOf('\n', at) + 1, at)
  const end = src.indexOf(`\n${indent}}`, at)
  return src.slice(at, end)
}

test('念到下一句时编辑器、阅读视图都不滚', () => {
  assert.doesNotMatch(body(read('src/editor/highlight.ts'), 'export function showSpeaking'), /scrollIntoView/)
  assert.doesNotMatch(body(read('src/main.ts'), 'private onLine('), /applyScroll|scrollTo|scrollIntoView/)
  assert.doesNotMatch(body(read('src/preview/highlight.ts'), 'show(root: HTMLElement'), /scrollIntoView|scrollTo/)
})

test('每帧改墨线粗细不碰 body', () => {
  for (const f of ['src/main.ts', 'src/ui/playbar.ts', 'src/preview/highlight.ts', 'src/editor/brush-layer.ts']) {
    assert.doesNotMatch(read(f), /setInkLevel\([^)]*\.body/, f)
  }
})
