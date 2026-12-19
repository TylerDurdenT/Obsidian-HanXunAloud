// SPDX-License-Identifier: AGPL-3.0-or-later
// 朗读列表切篇时的先来后到（GPT 2026-12-19 审出来的六个问题）：打开笔记要等，等的时候用户可能已经按了停、
// 点了别的篇、把标签页换成了别的笔记。等完回来先核对，不对就不念。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ListPlayer, pickTab, type ListDeps } from '../src/playlist/player'

interface View { file: string }

/** 假的库：items 是列表，empty 里的笔记念不出东西，missing 里的找不到；open 等 delays[路径] 毫秒 */
function harness(items: string[], opts: { empty?: string[], missing?: string[], delays?: Record<string, number> } = {}) {
  const started: string[] = []
  const at: number[] = []
  const done: Array<{ auto: boolean, d: number }> = []
  const opened: string[] = []
  let swap: ((v: View) => void) | null = null
  const deps: ListDeps<string, View> = {
    items: () => items,
    find: (p) => (opts.missing?.includes(p) ? null : p),
    open: async (f) => {
      opened.push(f)
      await new Promise((r) => setTimeout(r, opts.delays?.[f] ?? 1))
      const v = { file: f }
      swap?.(v)
      return v
    },
    shows: (v, f) => v.file === f,
    start: (v, i) => {
      if (opts.empty?.includes(v.file)) return false
      started.push(v.file)
      at.push(i)
      return true
    },
    done: (auto, d) => done.push({ auto, d }),
  }
  return { player: new ListPlayer(deps), started, at, done, opened, onOpen: (f: (v: View) => void) => (swap = f) }
}

test('下一篇还在打开时按了停，开好了也不念', async () => {
  const h = harness(['a.md', 'b.md'], { delays: { 'b.md': 20 } })
  const p = h.player.play(1, 1, true)
  h.player.cancel()
  await p
  assert.deepEqual(h.started, [])
})

test('先点 B 再点 C，B 开得慢，最后念的是 C', async () => {
  const h = harness(['a.md', 'b.md', 'c.md'], { delays: { 'b.md': 30, 'c.md': 5 } })
  const pb = h.player.play(1)
  const pc = h.player.play(2)
  await Promise.all([pb, pc])
  assert.deepEqual(h.started, ['c.md'])
})

test('打开的时候那一页被换成了别的笔记，不念别的笔记', async () => {
  const h = harness(['a.md', 'b.md'])
  h.onOpen((v) => { v.file = 'Draft.md' })
  await h.player.play(1, 1, true)
  assert.deepEqual(h.started, [])
})

test('空笔记、纯代码的笔记跳过，接着念后面的', async () => {
  const h = harness(['a.md', 'empty.md', 'code.md', 'd.md'], { empty: ['empty.md', 'code.md'] })
  await h.player.play(1, 1, true)
  assert.deepEqual(h.started, ['d.md'])
  const h2 = harness(['a.md', 'empty.md'], { empty: ['empty.md'] })
  await h2.player.play(1, 1, true)
  assert.deepEqual(h2.started, [])
  assert.deepEqual(h2.done, [{ auto: true, d: 1 }])
})

test('上一篇找不到时往前找，不往后绕回正在念的这篇', async () => {
  const h = harness(['a.md', 'gone.md', 'c.md'], { missing: ['gone.md'] })
  await h.player.play(1, -1)
  assert.deepEqual(h.started, ['a.md'])
  assert.deepEqual(h.opened, ['a.md'])
  const h2 = harness(['gone.md', 'b.md'], { missing: ['gone.md'] })
  await h2.player.play(0, -1)
  assert.deepEqual(h2.started, [])
  assert.deepEqual(h2.done, [{ auto: false, d: -1 }])
})

test('等的时候列表被挪了，按路径找回它现在的位置', async () => {
  const items = ['a.md', 'b.md']
  const h = harness(items)
  const p = h.player.play(1)
  items.unshift('new.md')
  await p
  assert.deepEqual(h.at, [2])
})

test('只换插件自己开的那个标签页，用户的标签页不动', () => {
  const tabs = [{ leaf: 'mine', file: 'Draft.md' }, { leaf: 'list', file: 'a.md' }]
  // 笔记已经开着：就在那一页念
  assert.equal(pickTab(tabs, 'Draft.md', null), 'mine')
  // 自己开的那页还是自己放进去的那篇：换成下一篇
  assert.equal(pickTab(tabs, 'b.md', { leaf: 'list', file: 'a.md' }), 'list')
  // 列表从用户的标签页开始念、用户后来在那页写 Draft：不算插件的，新开一页
  assert.equal(pickTab(tabs, 'b.md', null), 'new')
  // 插件开的那页被用户换成了别的笔记：那页归用户了，新开一页
  assert.equal(pickTab(tabs, 'b.md', { leaf: 'mine', file: 'a.md' }), 'new')
  // 插件开的那页关掉了
  assert.equal(pickTab(tabs, 'b.md', { leaf: 'closed', file: 'a.md' }), 'new')
})
