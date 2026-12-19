// SPDX-License-Identifier: AGPL-3.0-or-later
// 朗读列表的切篇。打开一篇笔记要等，等的时候用户可能按了停、点了别的篇、把那一页换成了别的笔记，
// 所以每次切篇领一个编号，等完回来编号不是最新的就作罢；打开的那页不是要念的那篇也不念，
// 免得把用户没选的笔记念出来、送去合成（GPT 2026-12-19 审出来的）。不碰 Obsidian，测试里用假的。

export interface ListDeps<F, V> {
  /** 列表现在的样子（等的时候可能被挪、被删） */
  items(): readonly string[]
  /** 按路径找笔记，找不到给 null */
  find(path: string): F | null
  /**
   * 把笔记开出来，给能念它的那一页；开不出来给 null。focus 时开好了先问 current()，
   * 还是最新的那次才把那一页亮到前面，过时的不抢界面
   */
  open(file: F, focus: boolean, current: () => boolean): Promise<V | null>
  /** 那一页现在是不是这篇 */
  shows(view: V, file: F): boolean
  /** 从头念第 i 篇；笔记里没有能念的（空的、只有代码）给 false */
  start(view: V, i: number): boolean
  /** 往这个方向再没有能念的了 */
  done(auto: boolean, d: 1 | -1): void
}

export class ListPlayer<F, V> {
  private req = 0
  /** 正在路上的那次切篇的编号；0 是没有 */
  private loading = 0
  /** 上一篇还在开着的话等它开完：同一个标签页先后开两篇，慢的那篇会把快的盖掉 */
  private opening: Promise<unknown> = Promise.resolve()

  constructor(private readonly deps: ListDeps<F, V>) {}

  /** 有一篇正在打开、还没开念（这时也得停得下来） */
  get pending(): boolean {
    return this.loading !== 0 && this.loading === this.req
  }

  /** 作废还在路上的切篇（按了停、念了别的） */
  cancel(): void {
    this.req++
  }

  /**
   * 从第 i 篇起往 d 的方向找第一篇能念的念。auto 是一篇念完自己接的：不抢焦点，
   * 而且用户手动点的那篇还在打开时让着它，不把它改成下一篇
   */
  async play(i: number, d: 1 | -1 = 1, auto = false): Promise<void> {
    if (auto && this.pending) return
    const req = ++this.req
    this.loading = req
    try {
      await this.run(req, i, d, auto)
    } finally {
      if (this.loading === req) this.loading = 0
    }
  }

  private async run(req: number, i: number, d: 1 | -1, auto: boolean): Promise<void> {
    const { deps } = this
    const current = () => req === this.req
    for (; i >= 0 && i < deps.items().length; i += d) {
      const path = deps.items()[i]
      const file = deps.find(path)
      if (!file) continue
      await this.opening
      if (!current()) return
      const opened = deps.open(file, !auto, current)
      this.opening = opened.catch(() => null)
      const view = await opened
      if (!current()) return
      if (!view || !deps.shows(view, file)) return
      // 等的时候列表可能被挪了，按路径找回它现在排第几
      const at = deps.items().indexOf(path)
      if (at < 0) return
      i = at
      if (deps.start(view, i)) return
    }
    if (current()) deps.done(auto, d)
  }
}

/**
 * 念列表时把笔记开在哪一页：笔记已经开着就用那一页；不然用插件自己开的那一页，但它得还开着、
 * 还是插件放进去的那篇（用户自己换成别的笔记，那页就归用户了）；都不行就新开一页（'new'）。
 * 用户自己的标签页一律不换，免得把正在写的笔记换掉。
 */
export function pickTab<L, F>(tabs: ReadonlyArray<{ leaf: L, file: F | null }>, file: F, own: { leaf: L, file: F } | null): L | 'new' {
  const showing = tabs.find((t) => t.file === file)
  if (showing) return showing.leaf
  if (own && tabs.some((t) => t.leaf === own.leaf && t.file === own.file)) return own.leaf
  return 'new'
}


/**
 * 念完一篇后插件自己的那一页记成什么：只有插件开进去的（opened）才记成自己的；
 * 那篇本来就开在某一页里（哪怕是用户在插件那页里自己换过去的），那页还是用户的，原来记的不变
 */
export function claimTab<L, F>(own: { leaf: L, file: F } | null, leaf: L, file: F, opened: boolean): { leaf: L, file: F } | null {
  return opened ? { leaf, file } : own
}
