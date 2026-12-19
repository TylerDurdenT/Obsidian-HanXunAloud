// SPDX-License-Identifier: AGPL-3.0-or-later
// 截图页：一块像 Obsidian 的笔记，底下挂上播放条，正文里一句标成念到的样子（毛笔另画一层，和插件里一样用 brush()）
import { brush, BoxRect } from '../../vendor/hanxunreader/core/src/brush'
import { setInkForm, setInkLevel } from '../../src/ink'
import { PlayBar } from '../../src/ui/playbar'

const q = new URLSearchParams(location.search)
const paused = q.get('paused') === '1'
const host = document.querySelector<HTMLElement>('.view-content')!
const form = (q.get('ink') ?? 'brush') as 'brush' | 'line' | 'wave' | 'none'
setInkForm(document.body, form)
setInkLevel(document.body, 0.55)
const bar = new PlayBar({
  toggle() {}, prev() {}, next() {}, jump() {}, stop() {}, exportMp3() {}, setRate() {}, mark() {}, locate() {},
  prevChapter() {}, nextChapter() {}, nextNote() {}, openList() {},
  ink: (v: number) => setInkLevel(document.querySelector<HTMLElement>('.view-content')!, v),
  textOf: () => '念到的那一句用一道毛笔托着',
}, () => 0.8)
bar.mount(host)
const listed = q.get('list') === '1'
bar.update({ cur: 6, first: 0, end: 18, paused, system: q.get('system') === '1', rate: 1.15, title: '示例笔记', chapters: listed, list: listed ? { at: 1, n: 5 } : null })
if (q.get('panel') === '1') (document.querySelector('.hanxun-aloud-speed') as HTMLElement).click()
if (q.get('stamp') === '1') document.querySelector('.hanxun-aloud-ji')!.classList.add('is-stamping', 'hx-freeze')

if (form === 'brush') {
  const o = host.getBoundingClientRect()
  const rects: BoxRect[] = []
  for (const r of Array.from(document.querySelector('.hanxun-aloud-speaking')!.getClientRects())) {
    rects.push({ left: r.left - o.left, top: r.top - o.top, right: r.right - o.left, bottom: r.bottom - o.top, width: r.width, height: r.height })
  }
  const layer = host.createDiv({ cls: 'hanxun-aloud-brush-layer' })
  layer.style.position = 'absolute'
  layer.style.left = '0'
  layer.style.top = '0'
  layer.createSvg('svg').append(brush(rects, { color: 'currentColor', opacity: 0.6 }))
}
