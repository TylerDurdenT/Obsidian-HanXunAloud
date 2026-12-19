// SPDX-License-Identifier: AGPL-3.0-or-later
// npm run smoke：在 Chrome 里把插件真的装一遍（假的 Obsidian、真的 CodeMirror），onload 抛错、侧边栏没有印、
// 命令少了都算失败。2026-11-18 那次插件整个不见了就是装的时候抛了错，测试和类型检查都看不出来。
// 要一个 Chrome 或 Chromium：默认 /usr/bin/google-chrome，别的地方用环境变量 CHROME；都没有就跳过（不算失败）
import esbuild from 'esbuild'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'

// 先在 Node 里查编好的 main.js 外面那层：一加载就出错时要弹一句话（不要 Chrome）
execFileSync(process.execPath, ['tools/smoke/guard.cjs', 'main.js'], { stdio: 'inherit' })

const chrome = process.env.CHROME ?? '/usr/bin/google-chrome'
if (!existsSync(chrome)) {
  console.log(`没有 Chrome（${chrome}），跳过装载冒烟`)
  process.exit(0)
}
const { chromium } = await import('playwright-core')
mkdirSync('build/smoke', { recursive: true })
writeFileSync('build/smoke/index.html', '<!doctype html><meta charset="utf-8"><div class="side-dock-ribbon"></div><div class="status-bar"></div><pre id="out"></pre><script src="page.js"></script>')
const want = ['read', 'read-note', 'pause', 'stop', 'previous', 'next', 'locate', 'mark', 'export-mp3', 'localize-images',
  'playlist-open', 'playlist-add-note', 'playlist-add-folder', 'next-note', 'previous-note', 'next-chapter', 'previous-chapter']
// 两遍：现在的 Obsidian；老一点的（CodeMirror 没有 layer，Obsidian 没有 getLanguage、AbstractInputSuggest），也要装得上
const runs = [
  ['现在的 Obsidian', { obsidian: './tools/smoke/obsidian-fake.ts' }],
  ['老一点的 Obsidian', { obsidian: './tools/smoke/obsidian-old.ts', '@codemirror/view': './tools/smoke/view-old.ts' }],
]
const browser = await chromium.launch({ executablePath: chrome })
const bad = []
for (const [name, alias] of runs) {
  await esbuild.build({
    entryPoints: ['tools/smoke/page.ts'], bundle: true, format: 'iife', outfile: 'build/smoke/page.js',
    platform: 'browser', alias, logLevel: 'warning',
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`file://${process.cwd()}/build/smoke/index.html`)
  const done = await page.waitForFunction(() => document.getElementById('out')?.textContent !== '', null, { timeout: 15000 }).then(() => true, () => false)
  const got = done ? JSON.parse(await page.textContent('#out')) : { ok: false, error: '插件的代码一加载就出错，onload 都没跑到' }
  await page.close()
  if (!got.ok) bad.push(`${name}：onload 抛错：${got.error}`)
  else {
    if (got.ribbon !== 1) bad.push(`${name}：侧边栏的印有 ${got.ribbon} 个`)
    for (const c of want) if (!got.commands.includes(c)) bad.push(`${name}：少了命令 ${c}`)
  }
  for (const e of errors) bad.push(`${name}：页面报错：${e}`)
}
await browser.close()
if (bad.length > 0) {
  for (const b of bad) console.error(b)
  process.exit(1)
}
console.log(`装载冒烟：现在的和老一点的 Obsidian 里都装得上，侧边栏一方印，${want.length} 条命令都在`)
