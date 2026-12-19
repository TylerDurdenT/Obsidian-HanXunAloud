// SPDX-License-Identifier: AGPL-3.0-or-later
// 朗读列表切篇时的先来后到（GPT 2026-12-19 审出来的六个问题）：打开笔记要等，等的时候用户可能已经按了停、
// 点了别的篇、把标签页换成了别的笔记。等完回来先核对，不对就不念。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claimTab, ListPlayer, pickTab, type ListDeps } from '../src/playlist/player'

interface View { file: string }

/** 假的库：items 是列表，empty 里的笔记念不出东西，missing 里的找不到；open 等 delays[路径] 毫秒 */
function harness(items: string[], opts: { empty?: string[], missing?: string[], delays?: Record<string, number> } = {}) {
  const started: string[] = []
  const at: number[] = []
  const done: Array<{ auto: boolean, d: number }> = []
  const opened: string[] = []
  const focused: string[] = []
  let inFlight = 0
  let maxInFlight = 0
  let swap: ((v: View) => void) | null = null
  const deps: ListDeps<string, View> = {
    items: () => items,
    find: (p) => (opts.missing?.includes(p) ? null : p),
    open: async (f, focus, current) => {
      opened.push(f)
      maxInFlight = Math.max(maxInFlight, ++inFlight)
      await new Promise((r) => setTimeout(r, opts.delays?.[f] ?? 1))
      inFlight--
      // 照 main.ts：开好了、还是最新的那次，才把那一页亮到前面
      if (focus && current()) focused.push(f)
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
  return { player: new ListPlayer(deps), started, at, done, opened, focused, maxInFlight: () => maxInFlight, onOpen: (f: (v: View) => void) => (swap = f) }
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

test('先点 B 再点 C：一次只开一篇，开慢了的 B 不把界面抢回去', async () => {
  const h = harness(['a.md', 'b.md', 'c.md'], { delays: { 'b.md': 30, 'c.md': 5 } })
  const pb = h.player.play(1)
  await new Promise((r) => setTimeout(r, 3))
  await Promise.all([pb, h.player.play(2)])
  assert.deepEqual(h.started, ['c.md'])
  // B 已经在开了；B 开完已经过时，不亮到前面；C 等 B 开完再开，同一个标签页不会被 B 后来盖掉
  assert.deepEqual(h.focused, ['c.md'])
  assert.equal(h.maxInFlight(), 1)
  assert.deepEqual(h.opened, ['b.md', 'c.md'])
})

test('手动点了 C、还在打开时上一篇自己念完，不被自动续播改成下一篇', async () => {
  const h = harness(['a.md', 'b.md', 'c.md'], { delays: { 'c.md': 20 } })
  const manual = h.player.play(2)
  // A 念完了，onEnd 要接 B
  const auto = h.player.play(1, 1, true)
  await Promise.all([manual, auto])
  assert.deepEqual(h.started, ['c.md'])
})

test('下一篇还在打开时算在忙，停得下来', async () => {
  const h = harness(['a.md', 'b.md'], { delays: { 'b.md': 20 } })
  assert.equal(h.player.pending, false)
  const p = h.player.play(1, 1, true)
  assert.equal(h.player.pending, true)
  h.player.cancel()
  assert.equal(h.player.pending, false)
  await p
  assert.deepEqual(h.started, [])
})

test('用户把插件那页换成 B、再从列表念 B，那页不重新算插件的，下一篇另开一页', () => {
  let own: { leaf: string, file: string } | null = { leaf: 'list', file: 'a.md' }
  // 用户在插件那页里自己打开了 B
  let tabs = [{ leaf: 'list', file: 'b.md' }]
  const at = pickTab(tabs, 'b.md', own)
  assert.equal(at, 'list')
  own = claimTab(own, 'list', 'b.md', false)
  assert.deepEqual(own, { leaf: 'list', file: 'a.md' })
  // 念完 B 接 C：那页是用户的了
  assert.equal(pickTab(tabs, 'c.md', own), 'new')
  // 插件自己开进去的才记成自己的
  own = claimTab(own, 'tab2', 'c.md', true)
  tabs = [...tabs, { leaf: 'tab2', file: 'c.md' }]
  assert.equal(pickTab(tabs, 'd.md', own), 'tab2')
})
