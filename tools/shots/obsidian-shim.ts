// SPDX-License-Identifier: AGPL-3.0-or-later
// 截图用的假 obsidian：只补播放条用到的那几样（Obsidian 往 HTMLElement 上加的 createDiv、setText 这些，setIcon 画一个简单的图）。
// 只给 tools/shots 用，不进插件
type Opts = { cls?: string; text?: string; type?: string; attr?: Record<string, string | number>; href?: string }
const P = HTMLElement.prototype as unknown as Record<string, unknown>
const apply = (el: Element, o?: Opts | string) => {
  if (typeof o === 'string') o = { cls: o }
  if (!o) return el
  if (o.cls) el.setAttribute('class', o.cls)
  if (o.text) el.textContent = o.text
  if (o.type) el.setAttribute('type', o.type)
  if (o.href) el.setAttribute('href', o.href)
  for (const [k, v] of Object.entries(o.attr ?? {})) el.setAttribute(k, String(v))
  return el
}
function createEl(this: Node, tag: string, o?: Opts | string) {
  const el = apply(document.createElement(tag), o)
  this.appendChild(el)
  return el
}
for (const T of [HTMLElement.prototype, DocumentFragment.prototype, SVGElement.prototype] as unknown as Array<Record<string, unknown>>) {
  T['createEl'] = createEl
  T['createDiv'] = function (this: Node, o?: Opts | string) { return createEl.call(this, 'div', o) }
  T['createSpan'] = function (this: Node, o?: Opts | string) { return createEl.call(this, 'span', o) }
  T['createSvg'] = function (this: Node, tag: string, o?: Opts) {
    const el = apply(document.createElementNS('http://www.w3.org/2000/svg', tag), o)
    this.appendChild(el)
    return el
  }
}
for (const T of [HTMLElement.prototype, SVGElement.prototype] as unknown as Array<Record<string, unknown>>) {
  T['setText'] = function (this: Element, s: string) { this.textContent = s }
  T['getText'] = function (this: Element) { return this.textContent }
  T['addClass'] = function (this: Element, c: string) { this.classList.add(c) }
  T['removeClass'] = function (this: Element, c: string) { this.classList.remove(c) }
  T['hasClass'] = function (this: Element, c: string) { return this.classList.contains(c) }
  T['toggleClass'] = function (this: Element, c: string, on: boolean) { this.classList.toggle(c, on) }
  T['detach'] = function (this: Element) { this.remove() }
  T['empty'] = function (this: Element) { this.replaceChildren() }
  T['show'] = function (this: HTMLElement) { this.hidden = false }
  T['hide'] = function (this: HTMLElement) { this.hidden = true }
  T['toggle'] = function (this: HTMLElement, show: boolean) { this.hidden = !show }
}
void P
for (const T of [Node.prototype]) {
  ;(T as unknown as Record<string, unknown>)['instanceOf'] = function (this: Node, C: new () => unknown) { return this instanceof C }
  Object.defineProperty(T, 'doc', { get(this: Node) { return this.ownerDocument ?? document } })
  Object.defineProperty(T, 'win', { get(this: Node) { return (this.ownerDocument ?? document).defaultView } })
}
;(globalThis as Record<string, unknown>)['createDiv'] = (o?: Opts | string) => apply(document.createElement('div'), o)
;(globalThis as Record<string, unknown>)['createFragment'] = () => document.createDocumentFragment()

const ICONS: Record<string, string> = {
  'skip-back': '<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/>',
  'skip-forward': '<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/>',
  'file-audio': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M10 17v-5l4 2"/>',
  'locate-fixed': '<line x1="2" x2="5" y1="12" y2="12"/><line x1="19" x2="22" y1="12" y2="12"/><line x1="12" x2="12" y1="2" y2="5"/><line x1="12" x2="12" y1="19" y2="22"/><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/>',
  square: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  'chevrons-left': '<path d="m11 17-5-5 5-5"/><path d="m18 17-5-5 5-5"/>',
  'chevrons-right': '<path d="m6 17 5-5-5-5"/><path d="m13 17 5-5-5-5"/>',
  'list-end': '<path d="M16 12H3"/><path d="M16 6H3"/><path d="M10 18H3"/><path d="M21 6v10a2 2 0 0 1-2 2h-5"/><path d="m16 16-2 2 2 2"/>',
  'list-music': '<path d="M21 15V6"/><path d="M18.5 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"/><path d="M12 12H3"/><path d="M16 6H3"/><path d="M12 18H3"/>',
}
export function setIcon(el: HTMLElement, name: string): void {
  // 图标是上面写死的 Lucide 路径，用 DOMParser 解析成 SVG 再放进去（不用 innerHTML）
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ''}</svg>`
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  el.replaceChildren(el.doc.importNode(parsed, true))
}
export function getLanguage(): string {
  return (globalThis as Record<string, unknown>)['__lang'] as string ?? 'zh'
}
/** i18n.ts 在没有 getLanguage 的老 Obsidian 上退回 moment.locale()，这里也给一个，不然截图页编不起来 */
export const moment = { locale: () => getLanguage() }
