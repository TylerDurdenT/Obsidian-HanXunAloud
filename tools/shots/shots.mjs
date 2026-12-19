// SPDX-License-Identifier: AGPL-3.0-or-later
// npm run shots：播放条和墨线的样子截成图（build/shots/）：浅色、深色、暂停、语速面板、系统声音、英文、盖「记」的那一下，
// 墨线默认是毛笔，另有细线、水波各一张。
// 改了播放条的样子先截图给作者看，再装进 Obsidian 试手感（汉埙Reader 的规矩）。
// 要一个 Chrome 或 Chromium：默认找 /usr/bin/google-chrome，别的地方用环境变量 CHROME 指过去
import esbuild from 'esbuild'
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

mkdirSync('build/shots', { recursive: true })
await esbuild.build({
  entryPoints: ['tools/shots/page.ts'], bundle: true, format: 'iife', outfile: 'build/shots/page.js',
  alias: { obsidian: './tools/shots/obsidian-shim.ts' }, logLevel: 'warning',
})
const css = readFileSync('styles.css', 'utf8')
const note = `<h1>示例笔记</h1><p>汉埙朗读把笔记念出来。<span class="hanxun-aloud-speaking">念到的那一句底下一笔毛笔，起笔稍重、后段飞白、末了出锋。</span>Each sentence gets a voice for its own language.</p><p>播放条浮在笔记底下正中，中间那方印就是播放和暂停。</p>`
const vars = (dark) => dark
  ? '--background-primary:#1e1e1e;--background-secondary:#262626;--background-modifier-border:#3a3a3a;--text-normal:#dadada;--text-muted:#a3a3a3;--text-faint:#666;'
  : '--background-primary:#ffffff;--background-secondary:#f6f6f6;--background-modifier-border:#e0e0e0;--text-normal:#222;--text-muted:#5c5c5c;--text-faint:#aaa;'
const html = (dark, lang) => `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font-family:-apple-system,"Segoe UI","PingFang SC","Noto Sans CJK SC",sans-serif;${vars(dark)}--shadow-s:0 1px 3px rgba(0,0,0,.12),0 4px 12px rgba(0,0,0,.08);--shadow-l:0 6px 24px rgba(0,0,0,.18);--font-ui-small:13px;--font-ui-smaller:12px;--font-ui-medium:15px;background:var(--background-primary);color:var(--text-normal)}
.view-content{position:relative;height:340px;overflow:hidden;padding:24px 48px;box-sizing:border-box;line-height:1.75;font-size:16px}
button{font:inherit;color:inherit;background:transparent;border:0;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
button:hover{background:var(--background-secondary)}
.clickable-icon{color:var(--text-muted)}
${css}
.hx-shot-layer{position:absolute;left:0;top:0}
.hx-freeze{animation-play-state:paused!important;animation-delay:-120ms!important}</style></head><body class="${dark ? 'theme-dark' : 'theme-light'}"><div class="view-content">${note}</div>
<script>window.__lang=${JSON.stringify(lang)}</script><script src="page.js"></script></body></html>`

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' })
const page = await browser.newPage({ viewport: { width: 760, height: 340 }, deviceScaleFactor: 2 })
const shots = [
  ['light', false, 'zh', ''], ['dark', true, 'zh', ''], ['paused', false, 'zh', 'paused=1'],
  ['speed-panel', false, 'zh', 'panel=1'], ['system-voice', true, 'zh', 'system=1'], ['english', false, 'en', ''],
  ['stamp', false, 'zh', 'stamp=1'], ['ink-line', false, 'zh', 'ink=line'], ['ink-wave', false, 'zh', 'ink=wave'], ['playlist', false, 'zh', 'list=1'], ['playlist-dark', true, 'zh', 'list=1'],
]
for (const [name, dark, lang, query] of shots) {
  writeFileSync('build/shots/index.html', html(dark, lang))
  await page.goto(`file://${process.cwd()}/build/shots/index.html?${query}`)
  await page.waitForTimeout(150)
  await page.screenshot({ path: `build/shots/${name}.png` })
  console.log(`build/shots/${name}.png`)
}
await browser.close()
