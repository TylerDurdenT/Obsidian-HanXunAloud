// SPDX-License-Identifier: AGPL-3.0-or-later
// 编辑器里正在念的那句标出来。朗读稿的位置就是开始念那一刻笔记原文里的位置；念着的时候用户还在改笔记，
// 就把开始以后的所有改动攒成一个 ChangeSet，标下一句之前把位置映射过去，标出来的还是同一句话。
// 标记本身只有很淡的底色和细线、水波的下划线（看 body 上墨线的类），毛笔另在 brush-layer.ts 里画。
import { ChangeSet, EditorState, Extension, StateEffect, StateField, Transaction } from '@codemirror/state'
import { Decoration, DecorationSet, EditorView } from '@codemirror/view'
import { brushLayer } from './brush-layer'

const setSpeaking = StateEffect.define<{ from: number; to: number } | null>()
const startTracking = StateEffect.define<ChangeSet>()

const mark = Decoration.mark({ class: 'hanxun-aloud-speaking' })

/** 开始念以后攒下来的改动；没在念时是 null */
const changesField = StateField.define<ChangeSet | null>({
  create: () => null,
  update(value: ChangeSet | null, tr: Transaction) {
    for (const e of tr.effects) {
      if (e.is(startTracking)) return e.value
      if (e.is(setSpeaking) && e.value === null) return null
    }
    return value && tr.docChanged ? value.compose(tr.changes) : value
  },
})

const speakingField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco: DecorationSet, tr: Transaction) {
    deco = deco.map(tr.changes)
    for (const e of tr.effects) {
      if (e.is(setSpeaking)) deco = e.value && e.value.to > e.value.from ? Decoration.set([mark.range(e.value.from, e.value.to)]) : Decoration.none
    }
    return deco
  },
  provide: (f) => EditorView.decorations.from(f),
})

/**
 * 编辑器扩展：在 onload 里现做，不在装插件的那一刻做。毛笔那一层用的是 CodeMirror 的 layer，
 * 万一用户的 Obsidian 带的 CodeMirror 没有它（或者做它时抛了错），就不要毛笔、只留淡底色，插件照样装得上
 */
export function highlightExtension(): { extensions: Extension[]; brush: boolean } {
  const extensions: Extension[] = [changesField, speakingField]
  try {
    extensions.push(brushLayer((s) => speakingOf(s)))
    return { extensions, brush: true }
  } catch (e) {
    console.warn('[hanxun-aloud] 编辑器里画不了毛笔，只留淡底色', e)
    return { extensions, brush: false }
  }
}

/** 开始念：从这一刻起攒改动 */
export function beginTracking(view: EditorView): void {
  view.dispatch({ effects: startTracking.of(ChangeSet.empty(view.state.doc.length)) })
}

/**
 * 攒的改动要是丢了（同一个标签页里切到别的笔记再切回来，编辑器的状态整个换过；切去过阅读视图），拿开始念那一刻的原文和现在的比一比，
 * 头尾一样的照样对得上，中间改过的那一截里的句子不标。没丢时什么都不做
 */
export function keepTracking(view: EditorView, src: string): void {
  if (view.state.field(changesField, false) !== null) return
  const now = view.state.doc.toString()
  const max = Math.min(src.length, now.length)
  let a = 0
  while (a < max && src[a] === now[a]) a++
  let z = 0
  while (z < max - a && src[src.length - 1 - z] === now[now.length - 1 - z]) z++
  const same = a === src.length && a === now.length
  view.dispatch({ effects: startTracking.of(same ? ChangeSet.empty(a)
    : ChangeSet.of({ from: a, to: src.length - z, insert: now.slice(a, now.length - z) }, src.length)) })
}

/** 开始念那一刻的 [from, to) 现在在哪（念着的时候笔记可能改过） */
export function mapRange(view: EditorView, from: number, to: number): [number, number] {
  const changes = view.state.field(changesField, false)
  return changes ? [changes.mapPos(from, 1), changes.mapPos(to, -1)] : [from, to]
}

/** 标出开始念那一刻的 [from, to)。不滚过去：很多人一边听上面一边在下面看、在下面写（作者 2026-11-17），要看念到哪点播放条上的「定位」 */
export function showSpeaking(view: EditorView, from: number, to: number): void {
  view.dispatch({ effects: setSpeaking.of(clamp(view, from, to)) })
}

/** 播放条上的「定位」：滚到念到的那句，放在中间，只滚这一次 */
export function scrollToSpeaking(view: EditorView, from: number, to: number): void {
  view.dispatch({ effects: EditorView.scrollIntoView(clamp(view, from, to).from, { y: 'center' }) })
}

function clamp(view: EditorView, from: number, to: number): { from: number; to: number } {
  const [a, b] = mapRange(view, from, to)
  const len = view.state.doc.length
  return { from: Math.min(a, len), to: Math.min(Math.max(a, b), len) }
}

/** 念到那句的标记现在在哪（没在念是 null），毛笔那一层看它变没变 */
export function speakingOf(state: EditorState): DecorationSet {
  return state.field(speakingField, false) ?? Decoration.none
}

export function clearSpeaking(view: EditorView): void {
  view.dispatch({ effects: setSpeaking.of(null) })
}
