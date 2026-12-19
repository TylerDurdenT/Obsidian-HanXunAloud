// SPDX-License-Identifier: AGPL-3.0-or-later
// 朗读列表：像听歌一样排一串笔记，一篇念完接着念下一篇（2026-12-19 作者要的）。
// 这里只管列表本身（加、删、挪、改名跟着改）和「章」怎么算，不碰 Obsidian，单元测试直接测；
// 开笔记、接着念、侧边栏那一页在 main.ts 和 ui/playlist-view.ts。
import type { Line } from '../script/markdown'

/** 加一个文件夹时按什么排：创建时间、修改时间、文件名 */
export const FOLDER_SORTS = ['ctime', 'mtime', 'name'] as const
export type FolderSort = typeof FOLDER_SORTS[number]

export interface Playlist {
  /** 笔记在库里的路径，按念的顺序 */
  items: string[]
  /** 正在念、或者上次念到的是第几篇；-1 是还没开始 */
  index: number
  /** 上次加文件夹时选的排法，下次照着默认 */
  sort: FolderSort
  desc: boolean
  recursive: boolean
}

export const DEFAULT_PLAYLIST: Playlist = { items: [], index: -1, sort: 'ctime', desc: false, recursive: true }

export function readPlaylist(raw: unknown): Playlist {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const items = Array.isArray(r['items']) ? r['items'].filter((p): p is string => typeof p === 'string' && p !== '') : []
  const index = typeof r['index'] === 'number' && Number.isInteger(r['index']) ? r['index'] : -1
  return {
    ...r,
    items,
    index: index >= 0 && index < items.length ? index : -1,
    sort: FOLDER_SORTS.find((s) => s === r['sort']) ?? DEFAULT_PLAYLIST.sort,
    desc: r['desc'] === true,
    recursive: r['recursive'] !== false,
  }
}

export interface NoteFile {
  path: string
  basename: string
  stat: { ctime: number; mtime: number }
}

// 中文名按拼音排（「第二章」在「序」前面），数字按大小排（2 在 10 前面）
const collator = new Intl.Collator(['zh-Hans-CN', 'en'], { numeric: true, sensitivity: 'base' })

/** 一个文件夹里的笔记排好顺序：时间一样的按文件名，文件名按「第2章」排在「第10章」前面那样的自然顺序 */
export function sortNotes(files: NoteFile[], sort: FolderSort, desc: boolean): string[] {
  const byName = (a: NoteFile, b: NoteFile) => collator.compare(a.basename, b.basename) || collator.compare(a.path, b.path)
  const key = (f: NoteFile) => (sort === 'ctime' ? f.stat.ctime : f.stat.mtime)
  const sorted = [...files].sort((a, b) => (sort === 'name' ? byName(a, b) : key(a) - key(b) || byName(a, b)))
  if (desc) sorted.reverse()
  return sorted.map((f) => f.path)
}

/** 加进列表：append 接在末尾，replace 换掉整个列表。已经在列表里的不再加第二遍 */
export function addNotes(list: Playlist, paths: string[], mode: 'append' | 'replace'): number {
  if (mode === 'replace') {
    list.items = []
    list.index = -1
  }
  const have = new Set(list.items)
  let added = 0
  for (const p of paths) {
    if (have.has(p)) continue
    have.add(p)
    list.items.push(p)
    added++
  }
  return added
}

export function removeAt(list: Playlist, i: number): void {
  if (i < 0 || i >= list.items.length) return
  list.items.splice(i, 1)
  if (i < list.index) list.index--
  else if (i === list.index) list.index = -1
}

/** 把第 from 篇挪到第 to 篇的位置，正在念的那篇跟着它走 */
export function moveItem(list: Playlist, from: number, to: number): void {
  const n = list.items.length
  if (from < 0 || from >= n || to < 0 || to >= n || from === to) return
  const [p] = list.items.splice(from, 1)
  list.items.splice(to, 0, p)
  const cur = list.index
  if (cur === from) list.index = to
  else if (from < cur && to >= cur) list.index--
  else if (from > cur && to <= cur) list.index++
}

/** 库里改了名、挪了地方：列表里的路径跟着改（挪的是文件夹时，底下的笔记都跟着改） */
export function renamePath(list: Playlist, from: string, to: string): boolean {
  let changed = false
  list.items = list.items.map((p) => {
    if (p === from) {
      changed = true
      return to
    }
    if (p.startsWith(from + '/')) {
      changed = true
      return to + p.slice(from.length)
    }
    return p
  })
  return changed
}

/** 库里删了：列表里也去掉（删的是文件夹时，底下的都去掉） */
export function deletePath(list: Playlist, path: string): boolean {
  let changed = false
  for (let i = list.items.length - 1; i >= 0; i--) {
    const p = list.items[i]
    if (p === path || p.startsWith(path + '/')) {
      removeAt(list, i)
      changed = true
    }
  }
  return changed
}

/**
 * 一篇笔记里「章」从哪开始：标题行的位置。只算最大的两级标题（用了 # 和 ## 就是这两级，只用 ## ### 就是这两级），
 * 小标题太碎，按「下一章」一下只跳一小段没意思。代码块和开头的 YAML 里的 # 不算。
 */
export function chapterStarts(text: string): number[] {
  const heads: { at: number; level: number }[] = []
  let fence: string | null = null
  let at = 0
  const lines = text.split('\n')
  let i = 0
  if (lines[0]?.trimEnd() === '---') {
    const end = lines.findIndex((l, k) => k > 0 && /^(---|\.\.\.)\s*$/.test(l))
    if (end > 0) {
      for (; i <= end; i++) at += lines[i].length + 1
    }
  }
  for (; i < lines.length; i++) {
    const line = lines[i]
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line)
    if (f) {
      if (fence === null) fence = f[1][0]
      else if (f[1][0] === fence) fence = null
    } else if (fence === null) {
      const h = /^\s{0,3}(#{1,6})[ \t]+\S/.exec(line)
      if (h) heads.push({ at, level: h[1].length })
    }
    at += line.length + 1
  }
  if (heads.length === 0) return []
  const top = Math.min(...heads.map((h) => h.level))
  return heads.filter((h) => h.level <= top + 1).map((h) => h.at)
}

/** 第 k 章从朗读稿的第几句开始：标题那一行之后第一句（标题本身也念，所以就是标题那句） */
function lineAt(lines: Line[], offset: number): number {
  return lines.findIndex((l) => l.end > offset)
}

/** 下一章从第几句念起；后面没有章了返回 null */
export function nextChapter(lines: Line[], starts: number[], cur: number): number | null {
  const now = lines[cur]
  if (!now) return null
  for (const s of starts) {
    if (s <= now.start) continue
    const i = lineAt(lines, s)
    if (i > cur) return i
  }
  return null
}

/** 上一章：这一章念了两句以上就回到这一章开头，不然回到上一章开头；前面没有章了回到第一句 */
export function previousChapter(lines: Line[], starts: number[], cur: number): number {
  const now = lines[cur]
  if (!now) return 0
  const begins = starts.map((s) => lineAt(lines, s)).filter((i) => i >= 0 && i <= cur)
  const here = begins.length ? begins[begins.length - 1] : 0
  if (cur - here >= 2) return here
  return begins.length >= 2 ? begins[begins.length - 2] : 0
}
