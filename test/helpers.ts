// SPDX-License-Identifier: AGPL-3.0-or-later
// 测试用的小工具：main.ts 引了 obsidian，测试里引不进来，用得着的小函数在这里照它的写法调用
import { noteScript } from '../src/script/markdown'
import { snippet } from '../src/export/name'

export const snippetForTest = (s: string): string => snippet(noteScript(s))
