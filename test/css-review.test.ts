// SPDX-License-Identifier: AGPL-3.0-or-later
// 社区目录自动审核 0.3.0 时对 styles.css 提的醒（2026-12-19）：:has 会让整页的选择器跟着失效重算，
// !important 让用户的 CSS 片段盖不过去。都不用，要的效果在挂上去的时候加个类、或者在代码里直接设
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

test('styles.css 里不用 :has', () => {
  assert.ok(!css.includes(':has('), ':has(')
})

test('styles.css 里不用 !important', () => {
  assert.ok(!css.includes('!important'), '!important')
})
