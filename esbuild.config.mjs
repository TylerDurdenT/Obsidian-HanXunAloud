// SPDX-License-Identifier: AGPL-3.0-or-later
// node esbuild.config.mjs            边改边编 main.js（watch）
// node esbuild.config.mjs production 编发行用的 main.js
// node esbuild.config.mjs probe      编 build/probe.cjs（npm run probe 用）
import esbuild from 'esbuild'

const mode = process.argv[2] ?? 'dev'
const banner = '/* 汉埙朗读 HanXun Aloud · AGPL-3.0-or-later · 源码 https://github.com/TylerDurdenT/Obsidian-HanXunAloud */'

const LOAD_GUARD = `} catch (e) {
  console.error('[hanxun-aloud] 加载失败 / failed to load', e)
  try { new (require('obsidian').Notice)('汉埙朗读没装上 / HanXun Aloud failed to load: ' + (e && e.message ? e.message : String(e)), 0) } catch (_) {}
  throw e
}`

const common = {
  bundle: true,
  // ws 要按 Node 的那份打（它在浏览器那份里只抛错）；Node 自带的模块 Obsidian 桌面版有，不打进去
  platform: 'node',
  format: 'cjs',
  target: 'es2022',
  logLevel: 'info',
  // ws 的两个可选加速包，没装时 ws 自己会退回纯 JavaScript
  external: ['bufferutil', 'utf-8-validate'],
}

if (mode === 'probe') {
  await esbuild.build({ ...common, entryPoints: ['tools/probe.ts'], outfile: 'build/probe.cjs' })
} else {
  const ctx = await esbuild.context({
    ...common,
    entryPoints: ['src/main.ts'],
    outfile: 'main.js',
    // 整个 main.js 包在 try 里：插件的代码一加载就出错时（onload 都跑不到），也弹一句话说原因，不悄悄消失（2026-11-18）
    banner: { js: `${banner}\ntry {` },
    footer: { js: LOAD_GUARD },
    external: [...common.external, 'obsidian', 'electron', '@codemirror/*', '@lezer/*'],
    sourcemap: mode === 'production' ? false : 'inline',
    minify: mode === 'production',
    treeShaking: true,
  })
  if (mode === 'production') {
    await ctx.rebuild()
    await ctx.dispose()
  } else {
    await ctx.watch()
  }
}
