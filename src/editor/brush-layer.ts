// SPDX-License-Identifier: AGPL-3.0-or-later
// 编辑器里的毛笔：CodeMirror 的一层（layer，和选区、光标同一种画法），量出念到那句的标记占了哪几行，
// 交给汉埙阅读的 brush() 在每一行底下画一笔。文字改了、折行变了、滚到别处，CodeMirror 会叫它重量重画。
import { EditorState, Extension, StateEffect } from '@codemirror/state'
import { DecorationSet, EditorView, layer, LayerMarker, ViewUpdate } from '@codemirror/view'
import { brush, BoxRect } from '../../vendor/hanxunreader/core/src/brush'
import { brushOn } from '../ink'

class BrushMarker implements LayerMarker {
  constructor(readonly rects: BoxRect[]) {}

  eq(other: LayerMarker): boolean {
    if (!(other instanceof BrushMarker) || other.rects.length !== this.rects.length) return false
    return this.rects.every((r, i) => {
      const o = other.rects[i]
      return Math.abs(r.left - o.left) < 0.5 && Math.abs(r.top - o.top) < 0.5 && Math.abs(r.width - o.width) < 0.5 && Math.abs(r.height - o.height) < 0.5
    })
  }

  draw(): HTMLElement {
    const div = createDiv({ cls: 'hanxun-aloud-brush' })
    const svg = div.createSvg('svg')
    svg.append(brush(this.rects, { color: 'currentColor', opacity: 0.6 }))
    return div
  }
}

/** 墨线的样子换了：叫这一层重画（毛笔画上或者拿掉） */
const redraw = StateEffect.define<null>()
export function redrawBrush(view: EditorView): void {
  view.dispatch({ effects: redraw.of(null) })
}

/**
 * 毛笔这一层。speaking 给出念到那句的标记（highlight.ts 的 speakingOf）。只在这几种时候重量重画：念到的那句换了、
 * 墨线的样子换了；正在念的时候文字改了、折行变了、滚到别处。没在念时什么都不做（长笔记里每次按键都量一遍会卡）
 */
export const brushLayer = (speaking: (state: EditorState) => DecorationSet): Extension => {
  if (typeof layer !== 'function') throw new Error('CodeMirror 没有 layer')
  return layer({
  above: false,
  class: 'hanxun-aloud-brush-layer',
  update(update: ViewUpdate): boolean {
    const now = speaking(update.state)
    if (now !== speaking(update.startState)) return true
    if (update.transactions.some((tr) => tr.effects.some((e) => e.is(redraw)))) return true
    if (now.size === 0) return false
    return update.docChanged || update.geometryChanged || update.viewportChanged
  },
  markers(view: EditorView): readonly LayerMarker[] {
    if (!brushOn(view.dom.doc)) return []
    const marks = view.contentDOM.querySelectorAll('.hanxun-aloud-speaking')
    if (marks.length === 0) return []
    // 这一层自己的那个元素和文档的左上角对齐，量出来的方框都换成相对它的
    const host = view.scrollDOM.querySelector(':scope > .hanxun-aloud-brush-layer')
    if (!host) return []
    const o = host.getBoundingClientRect()
    const rects: BoxRect[] = []
    for (const m of Array.from(marks)) {
      for (const r of Array.from(m.getClientRects())) {
        rects.push({ left: r.left - o.left, top: r.top - o.top, right: r.right - o.left, bottom: r.bottom - o.top, width: r.width, height: r.height })
      }
    }
    return rects.length > 0 ? [new BrushMarker(rects)] : []
  },
})
}
