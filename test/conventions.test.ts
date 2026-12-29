// SPDX-License-Identifier: AGPL-3.0-or-later
// 发出去以后就不能随手改的名字（CLAUDE.md「不能随手改的约定」）。改了这里的测试会红：真要改，先写迁移代码，再改测试。
// 新加的也在这里登记一笔。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DEFAULTS } from '../src/settings'
import { ROUTES } from '../src/edge/protocol'

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

test('插件 id：Obsidian 按它找插件目录、存设置，用户的快捷键也记在「id:命令」上', () => {
  assert.equal(JSON.parse(read('manifest.json')).id, 'hanxun-aloud')
  assert.equal(JSON.parse(read('manifest.json')).isDesktopOnly, true)
  // 目录只按名字和描述搜：TTS、text to speech 这两个词要在里面（2026-11-18）
  const m = JSON.parse(read('manifest.json')) as { name: string; description: string }
  assert.match(m.name, /TTS/)
  assert.match(m.description, /text to speech/i)
})

test('命令的 id：用户绑的快捷键记在它上面', () => {
  const ids = [...read('src/main.ts').matchAll(/addCommand\(\{ id: '([^']+)'/g)].map((m) => m[1])
  assert.deepEqual(ids, ['read', 'read-note', 'pause', 'stop', 'previous', 'next', 'locate', 'mark', 'export-mp3', 'localize-images',
    'playlist-open', 'playlist-add-note', 'playlist-add-folder', 'next-note', 'previous-note', 'next-chapter', 'previous-chapter'])
})

test('data.json 的字段名', () => {
  assert.deepEqual(Object.keys(DEFAULTS), ['rate', 'voiceZh', 'voiceEn', 'edgeRoute', 'contextMenu', 'mp3Folder', 'inkForm', 'inkPace', 'imageTools', 'imagesEnabled', 'imageFolder', 'imagesToJpeg', 'imageOptions', 'imageInteract', 'playlist'])
})

test('连法表的顺序：edgeRoute 存的是下标，只能往后加', () => {
  assert.deepEqual(ROUTES.map((r) => `${r.host} v${r.gec}`), [
    'api.msedgeservices.com v2', 'speech.platform.bing.com v2', 'api.msedgeservices.com v1',
  ])
})

test('CSS 类名：用户可能在自己的 CSS 片段里改高亮的样子', () => {
  const css = read('styles.css')
  for (const c of ['hanxun-aloud-speaking', 'hanxun-aloud-ribbon', 'hanxun-aloud-status', 'hanxun-aloud-bar', 'hanxun-aloud-seal', 'hanxun-aloud-ji', 'hanxun-aloud-ink-line', 'hanxun-aloud-ink-wave', 'hanxun-aloud-brush-layer', 'hanxun-aloud-img-no-resize', 'hanxun-aloud-img-no-zoom', 'hanxun-aloud-fix-video', 'hanxun-aloud-lightbox-bar', 'hanxun-aloud-lightbox-btn']) assert.ok(css.includes(`.${c}`), c)
})

test('墨线的样子：data.json 里存的名字，body 上的类是 hanxun-aloud-ink-<名字>', async () => {
  const { INK_FORMS } = await import('../src/ink')
  assert.deepEqual([...INK_FORMS], ['brush', 'line', 'wave', 'none'])
})
