// SPDX-License-Identifier: AGPL-3.0-or-later
// 从汉埙Reader 抄来的那几个文件（vendor/hanxunreader/）只许从那边改、再抄过来，不许在这里改。
// 家族的规矩（秦简译校 docs/family.md「抽共享代码的规矩」第 3 条）：仓库都私有的时候，共享就是带版本号的副本，
// 头上写清楚从哪个提交抄来，副本被改过就报红。
//
//   node tools/vendor.mjs check                  核对副本和 vendor/hanxunreader/SOURCE.json 里记的一样（check.sh 跑这一条）
//   node tools/vendor.mjs sync <汉埙Reader 的目录>  按 SOURCE.json 的文件清单重新抄一遍，记下那边的提交号
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const vendor = join(root, 'vendor', 'hanxunreader')
const sourceFile = join(vendor, 'SOURCE.json')
const sha = (b) => createHash('sha256').update(b).digest('hex')

const [cmd, from] = process.argv.slice(2)
const source = JSON.parse(readFileSync(sourceFile, 'utf8'))

if (cmd === 'check') {
  const bad = []
  for (const [path, want] of Object.entries(source.files)) {
    const p = join(vendor, path)
    if (!existsSync(p)) bad.push(`${path}：不见了`)
    else if (sha(readFileSync(p)) !== want) bad.push(`${path}：和汉埙Reader ${source.commit.slice(0, 7)} 那份不一样了`)
  }
  if (bad.length > 0) {
    console.error('vendor/hanxunreader/ 里的副本被改过。要改先改汉埙Reader 那边，合进去以后在这里跑 node tools/vendor.mjs sync <汉埙Reader 的目录>：')
    for (const b of bad) console.error('  ' + b)
    process.exit(1)
  }
  console.log(`vendor：${Object.keys(source.files).length} 个文件和汉埙Reader ${source.commit.slice(0, 7)} 一致`)
} else if (cmd === 'sync' && from) {
  const commit = execFileSync('git', ['-C', from, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const files = {}
  for (const path of Object.keys(source.files)) {
    const b = readFileSync(join(from, path))
    mkdirSync(dirname(join(vendor, path)), { recursive: true })
    writeFileSync(join(vendor, path), b)
    files[path] = sha(b)
  }
  writeFileSync(sourceFile, JSON.stringify({ repo: source.repo, commit, files }, null, 2) + '\n')
  console.log(`抄好了 ${Object.keys(files).length} 个文件，汉埙Reader ${commit.slice(0, 7)}`)
} else {
  console.error('用法：node tools/vendor.mjs check | sync <汉埙Reader 的目录>')
  process.exit(2)
}
