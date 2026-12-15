// SPDX-License-Identifier: AGPL-3.0-or-later
// 发一版之前：核对版本号三处一致（manifest.json、package.json、versions.json），跑 tools/check.sh，
// 把要挂到 GitHub Release 上的三个文件放进 build/release/，再从 docs/releases/<版本>.md 取这一版的说明。
//
//   node tools/release.mjs 0.2.0     版本号要和 manifest.json 里的一样（GitHub 的标签也写这个，前面不加 v）
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const want = process.argv[2]
const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'))
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const versions = JSON.parse(readFileSync('versions.json', 'utf8'))
const bad = []
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) bad.push(`manifest.json 的 version「${manifest.version}」要写成 x.y.z`)
if (want && want !== manifest.version) bad.push(`要发 ${want}，manifest.json 里是 ${manifest.version}`)
if (pkg.version !== manifest.version) bad.push(`package.json 是 ${pkg.version}，manifest.json 是 ${manifest.version}`)
if (versions[manifest.version] !== manifest.minAppVersion) bad.push(`versions.json 里没有「"${manifest.version}": "${manifest.minAppVersion}"」`)
const notes = `docs/releases/${manifest.version}.md`
if (!existsSync(notes)) bad.push(`还没写这一版的说明 ${notes}`)
if (bad.length > 0) {
  for (const b of bad) console.error(b)
  process.exit(1)
}
execFileSync('sh', ['tools/check.sh'], { stdio: 'inherit' })
mkdirSync('build/release', { recursive: true })
for (const f of ['main.js', 'manifest.json', 'styles.css']) copyFileSync(f, `build/release/${f}`)
writeFileSync('build/release/notes.md', readFileSync(notes, 'utf8'))
console.log(`\nbuild/release/ 里是 ${manifest.version} 要挂到 Release 上的 main.js、manifest.json、styles.css 和说明 notes.md`)
