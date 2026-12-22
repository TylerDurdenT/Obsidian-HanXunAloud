// SPDX-License-Identifier: AGPL-3.0-or-later
// 存好的 MP3 放在哪：设置里没填就跟着 Obsidian 自己的「附件放在哪」（返回 null）；填了就是库里的一个文件夹，
// 「./」开头的算这篇笔记所在文件夹底下的（比如 ./听书），别的从库的根算起（比如 朗读/MP3）。
// 两边的斜杠、反斜杠、连着的斜杠都理顺，「..」不认（不许跑出库外，也不好猜用户的意思）。
export function mp3Folder(setting: string, notePath: string): string | null {
  let s = setting.trim().replace(/\\/g, '/')
  if (s === '' || s === '/') return null
  let base = ''
  if (s === '.' || s.startsWith('./')) {
    const cut = notePath.lastIndexOf('/')
    base = cut >= 0 ? notePath.slice(0, cut) : ''
    s = s.slice(1)
  }
  const parts = [...base.split('/'), ...s.split('/')].map((p) => p.trim()).filter((p) => p !== '' && p !== '.')
  if (parts.some((p) => p === '..')) return null
  return parts.join('/')
}

/** 文件夹里已经有的名字占没占用：不分大小写，Windows、macOS 上「Foo.mp3」和「foo.mp3」是同一个文件 */
export function takenIn(names: string[]): (path: string) => boolean {
  const have = new Set(names.map((n) => n.toLowerCase()))
  return (path) => have.has(path.slice(path.lastIndexOf('/') + 1).toLowerCase())
}

/** 文件夹里没被占用的名字：「笔记.mp3」占了就「笔记 1.mp3」「笔记 2.mp3」…… */
export function freeName(folder: string, name: string, taken: (path: string) => boolean): string {
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  const at = (n: string) => (folder === '' ? n : `${folder}/${n}`)
  for (let i = 0; ; i++) {
    const p = at(i === 0 ? name : `${stem} ${i}${ext}`)
    if (!taken(p)) return p
  }
}
