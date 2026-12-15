// SPDX-License-Identifier: AGPL-3.0-or-later
// 念到那句的「墨线」：样子和起伏照汉埙阅读（「声与纸」第八轮，作者 2026-11-08 定的四种样子、0～5 档的起伏）。
// 样子挂在 body 的一个类上（hanxun-aloud-ink-brush、-line、-wave、-none），编辑器和阅读视图的 CSS 都看它；
// 毛笔是汉埙阅读 core/src/brush.ts 的那一笔（原样抄在 vendor/），::highlight 和 CodeMirror 的标记画不了，另画一层 SVG。
// 粗细跟着声音：body 上两个 CSS 变量，--hanxun-aloud-ink 给细线、水波，--hx-brush 给毛笔描边（汉埙阅读的 brushOf）。
export const INK_FORMS = ['brush', 'line', 'wave', 'none'] as const
export type InkForm = (typeof INK_FORMS)[number]

export function inkClass(form: InkForm): string {
  return `hanxun-aloud-ink-${form}`
}

/** 换样子：body 上只留一个墨线的类（每个窗口的 body 都要设，笔记能拖成独立窗口） */
export function setInkForm(body: HTMLElement, form: InkForm): void {
  for (const f of INK_FORMS) body.toggleClass(inkClass(f), f === form)
}

/** 墨线这一刻的粗细（v 是 0～1 的音量）：细线 1.2～2.8 像素，毛笔描边 0～2.2 像素 */
export function setInkLevel(body: HTMLElement, v: number): void {
  const px = 1.2 + 1.6 * v
  body.style.setProperty('--hanxun-aloud-ink', `${px.toFixed(2)}px`)
  body.style.setProperty('--hx-brush', `${Math.max(0, (px - 1.2) * 1.4).toFixed(2)}px`)
}

export function clearInkLevel(body: HTMLElement): void {
  body.style.removeProperty('--hanxun-aloud-ink')
  body.style.removeProperty('--hx-brush')
}

export function brushOn(doc: Document): boolean {
  return doc.body.hasClass(inkClass('brush'))
}
