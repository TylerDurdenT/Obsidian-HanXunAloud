// SPDX-License-Identifier: AGPL-3.0-or-later
// 装载冒烟的第三遍，在 Node 里：编好的 main.js 一加载就出错时（这里让 @codemirror/view 一引用就抛错），
// 外面包的那层要弹一句「汉埙朗读没装上」，不能悄悄消失。正常的那一遍不能弹
// 照 Obsidian 装插件的做法：读出 main.js 的字，包成 function (require, module, exports) 跑
const fs = require('fs')
const code = fs.readFileSync(process.argv[2] || 'main.js', 'utf8')

function load(broken) {
  const notices = []
  const obsidian = new Proxy({ Notice: class { constructor(m) { notices.push(String(m)) } } }, { get: (t, k) => (k in t ? t[k] : class {}) })
  const req = (r) => {
    if (r === 'obsidian') return obsidian
    if (broken && r === '@codemirror/view') throw new Error('假装 CodeMirror 坏了')
    return require(r)
  }
  const mod = { exports: {} }
  let threw = false
  const quiet = console.error
  console.error = () => {}
  try {
    new Function('require', 'module', 'exports', code)(req, mod, mod.exports)
  } catch {
    threw = true
  }
  console.error = quiet
  return { threw, notices, loaded: typeof mod.exports.default === 'function' }
}

const ok = load(false)
const bad = load(true)
const errors = []
if (ok.threw || !ok.loaded || ok.notices.length > 0) errors.push(`正常加载时出了错或弹了话：${ok.notices.join(' / ')}`)
if (!bad.threw || !bad.notices.some((n) => n.includes('HanXun Aloud failed to load'))) errors.push('一加载就出错时没弹「汉埙朗读没装上」')
if (errors.length > 0) {
  for (const e of errors) console.error(e)
  process.exit(1)
}
console.log('装载冒烟：main.js 一加载就出错时会弹「汉埙朗读没装上」')
