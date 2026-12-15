// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Line } from '../script/markdown'

/** 存 MP3 时文件名里用的一小截：选中那段的头十几个字，去掉文件名、Obsidian 链接里不能有的字符 */
export function snippet(lines: Line[]): string {
  const s = lines.map((l) => l.text).join(' ').replace(/[\\/:*?"<>|#^[\]\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim()
  return [...s].slice(0, 16).join('').trim() || 'selection'
}
