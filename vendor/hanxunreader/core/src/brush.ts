// SPDX-License-Identifier: AGPL-3.0-or-later
// 墨线的「毛笔」形态：念到的那句底下画一笔横画，起笔稍重、行笔略轻、收笔出锋，边上带一点不齐，像毛笔蘸墨写的（作者 2026-11-08 想要水墨毛笔的样子）。
// ::highlight 里只能写颜色和下划线，画不了这样的形状，所以交给 foliate-js 的 Overlayer（每一章一层 SVG，排版变了它自己重画），
// 这里只管按每一行的方框算出一笔的轮廓。随机的抖动按方框的位置算种子，同一行每次重画都一样，不会一闪一闪地变。
// 跟着声音变粗变细：轮廓不动，再用同一个颜色描一道边，边的粗细是 CSS 变量 --hx-brush（main.ts 的 setInk 每帧改它）。

export interface BoxRect { left: number; top: number; right: number; bottom: number; width: number; height: number }

const SVG = 'http://www.w3.org/2000/svg'
// 笔画粗细绑在 CSS 变量上，跟着声音每帧变的是变量，不是这里。写成常量交给 style：Obsidian 插件汉埙朗读原样抄了这个文件，
// Obsidian 社区目录的审核不许在元素上直接设写死的样式值（2026-12-19 汉埙朗读 0.3.0 栽在这两行上），设一个变量绑定照常可以
const BRUSH_WIDTH = 'var(--hx-brush, 0px)'
const INK_WIDTH = 'var(--hx-ink, 1.5px)'

/** 同一行被行内元素切成好几段的方框并成一段：横排按下沿、竖排按右沿 */
export function mergeLines(rects: readonly BoxRect[], vertical: boolean): BoxRect[] {
  const out: BoxRect[] = []
  for (const r of rects) {
    if (r.width <= 0 || r.height <= 0) continue
    const last = out[out.length - 1]
    const same = last !== undefined && (vertical
      ? Math.abs(last.right - r.right) < Math.max(2, r.width * 0.3) && r.top <= last.bottom + r.width
      : Math.abs(last.bottom - r.bottom) < Math.max(2, r.height * 0.3) && r.left <= last.right + r.height)
    if (last !== undefined && same) {
      const left = Math.min(last.left, r.left)
      const top = Math.min(last.top, r.top)
      const right = Math.max(last.right, r.right)
      const bottom = Math.max(last.bottom, r.bottom)
      out[out.length - 1] = { left, top, right, bottom, width: right - left, height: bottom - top }
    } else out.push({ ...r })
  }
  return out
}

/** 按方框的位置算出来的伪随机数（0～1），同一个方框每次一样 */
function rng(seed: number): () => number {
  let s = (Math.floor(seed) * 2654435761) >>> 0 || 1
  return () => {
    s ^= s << 13; s >>>= 0
    s ^= s >>> 17
    s ^= s << 5; s >>>= 0
    return s / 4294967296
  }
}

/** 一笔的粗细在 t（0～1，从起笔到收笔）处是最粗处的几成：起笔顿一下、行笔略提、末了出锋 */
export function brushWidth(t: number): number {
  if (t < 0.05) return 1.15 + 0.1 * Math.sin(Math.PI * t / 0.05)
  if (t < 0.14) return 1.15 - 0.4 * ((t - 0.05) / 0.09)
  if (t > 0.78) return Math.max(0.06, 0.75 - 0.69 * ((t - 0.78) / 0.22))
  return 0.75 + 0.06 * Math.sin(Math.PI * (t - 0.14) / 0.64)
}

/** 从 a 到 b（t 的范围）沿着这一行画一条带子，lane 是在笔画宽度里的哪一段（0～1 的起止），返回 path 数据 */
function band(r: BoxRect, vertical: boolean, W: number, from: number, to: number, lane: readonly [number, number],
  rand: () => number, phase: number): string {
  const len = vertical ? r.height : r.width
  const n = Math.max(4, Math.min(80, Math.round(len * (to - from) / 5)))
  const one: Array<[number, number]> = []
  const two: Array<[number, number]> = []
  for (let i = 0; i <= n; i++) {
    const t = from + (to - from) * i / n
    const w = W * brushWidth(t)
    // 行笔不是一条死直线：一点缓慢的起伏，横画末端往上挑一点
    const drift = Math.sin(t * Math.PI * 1.3 + phase) * W * 0.16 - (vertical ? 0 : t * t * W * 0.3)
    const a = -w / 2 + w * lane[0] + (rand() - 0.5) * W * 0.12
    const b = -w / 2 + w * lane[1] + (rand() - 0.5) * W * 0.12
    if (vertical) {
      const y = r.top + t * len
      const x = r.right + W * 0.9 + drift
      one.push([x - a, y])
      two.push([x - b, y])
    } else {
      const x = r.left + t * len
      const y = r.bottom + W * 0.6 + drift
      one.push([x, y + a])
      two.push([x, y + b])
    }
  }
  const pts = [...one, ...two.reverse()]
  return `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`
}

/** 一行的一笔：实的那段、散开的几缕（飞白），dry 是实的那段写到哪（0～1），1 是不散 */
export interface Stroke { body: string; streaks: string[]; dry: number }

/**
 * 一行的一笔。前大半是实的一笔，墨渐渐干了，后段散成三缕、缕和缕之间露出纸（飞白），有的缕先断。
 * 实的那段和散开的几缕有一截叠着：实的那段在那一截里慢慢淡下去、几缕慢慢浓起来（brush 里的渐变），看不出在哪儿换的。
 * 横排沿着下沿从左写到右、末端稍稍上扬；竖排沿着右沿从上写到下。粗细跟字号走（方框高度的两成上下，3～7 像素）
 */
export function strokeOf(r: BoxRect, vertical: boolean): Stroke | null {
  const len = vertical ? r.height : r.width
  const em = vertical ? r.width : r.height
  if (len < 2 || em <= 0) return null
  const W = Math.min(7, Math.max(3, em * 0.2))
  const rand = rng(r.left * 7 + r.top * 13 + len)
  const phase = rand() * Math.PI * 2
  // 短的（一两个字）不散，就是一笔
  const dry = len > em * 3 ? 0.62 + rand() * 0.12 : 1
  const body = band(r, vertical, W, 0, dry, [0, 1], rand, phase)
  const streaks: string[] = []
  if (dry < 1) {
    const lanes: ReadonlyArray<readonly [number, number]> = [[0, 0.24], [0.36, 0.62], [0.72, 1]]
    for (const lane of lanes) {
      const end = 0.86 + rand() * 0.14
      streaks.push(band(r, vertical, W, dry - FADE, end, lane, rand, phase))
    }
  }
  return { body, streaks, dry }
}

/** 实的那段和几缕叠着的那一截有多长（占一行的几成） */
const FADE = 0.22

let gradients = 0

/** 沿着一行的渐变：stops 是 [位置 0～1, 浓淡 0～1] */
function gradient(r: BoxRect, vertical: boolean, stops: ReadonlyArray<readonly [number, number]>, color: string): SVGLinearGradientElement {
  const g = document.createElementNS(SVG, 'linearGradient')
  g.id = `hx-ink-${++gradients}`
  g.setAttribute('gradientUnits', 'userSpaceOnUse')
  g.setAttribute('x1', String(vertical ? 0 : r.left))
  g.setAttribute('x2', String(vertical ? 0 : r.right))
  g.setAttribute('y1', String(vertical ? r.top : 0))
  g.setAttribute('y2', String(vertical ? r.bottom : 0))
  for (const [at, a] of stops) {
    const s = document.createElementNS(SVG, 'stop')
    s.setAttribute('offset', String(Math.max(0, Math.min(1, at))))
    s.setAttribute('stop-color', color)
    s.setAttribute('stop-opacity', a.toFixed(3))
    g.append(s)
  }
  return g
}

/** Overlayer 的画法：(方框们, 选项) → 一组 SVG 元素 */
export function brush(rects: BoxRect[], options: { color?: string; opacity?: number; vertical?: boolean; ink?: string } = {}): SVGGElement {
  const g = document.createElementNS(SVG, 'g')
  const color = options.color ?? '#000'
  const vertical = options.vertical === true
  // 透明度给整组：实的那段和散开的几缕叠在一起时不会叠出深一块
  g.setAttribute('opacity', String(options.opacity ?? 0.6))
  g.setAttribute('stroke-linejoin', 'round')
  g.style.setProperty('stroke-width', BRUSH_WIDTH)
  if (options.ink !== undefined) g.style.setProperty('--hx-brush', options.ink)
  for (const r of mergeLines(rects, vertical)) {
    const k = strokeOf(r, vertical)
    if (k === null) continue
    // 墨色由浓到淡：起笔最浓，行笔慢慢淡，到了要散开的那一截里淡没；几缕从那一截里浓起来，再淡到收笔
    const d = k.dry
    const body = d < 1
      ? gradient(r, vertical, [[0, 1], [0.12, 0.96], [d - FADE, 0.8], [d - FADE * 0.4, 0.45], [d, 0]], color)
      : gradient(r, vertical, [[0, 1], [0.5, 0.85], [1, 0.6]], color)
    g.append(body)
    const p = document.createElementNS(SVG, 'path')
    p.setAttribute('d', k.body)
    p.setAttribute('fill', `url(#${body.id})`)
    // 只有实的那段跟着声音描粗，飞白的几缕不描，缕和缕之间一直露着纸
    p.setAttribute('stroke', `url(#${body.id})`)
    g.append(p)
    if (k.streaks.length > 0) {
      const dryG = gradient(r, vertical, [[d - FADE, 0], [d - FADE * 0.4, 0.5], [d, 0.72], [0.9, 0.4], [1, 0.15]], color)
      g.append(dryG)
      for (const sd of k.streaks) {
        const q = document.createElementNS(SVG, 'path')
        q.setAttribute('d', sd)
        q.setAttribute('fill', `url(#${dryG.id})`)
        q.setAttribute('stroke', 'none')
        g.append(q)
      }
    }
  }
  return g
}

/**
 * 竖排的圈点：高亮画成字右边一串小圆点（古人读竖排书在字旁加点、加圈），每个字一点。
 * 原来是 ::highlight 的点状下划线，Chromium 在竖排里只肯画在字的左边（text-underline-position 不认），
 * 作者 11-07 说左边也行；毛笔那一层有了以后照它交给 Overlayer，挪到右边（2026-11-09）。横排不用它
 */
export function dots(rects: BoxRect[], options: { color?: string } = {}): SVGGElement {
  const g = document.createElementNS(SVG, 'g')
  g.setAttribute('fill', options.color ?? '#000')
  for (const r of mergeLines(rects, true)) {
    const em = r.width
    if (em <= 0 || r.height <= 0) continue
    const step = em
    const radius = Math.max(1.4, Math.min(2.6, em * 0.09))
    const x = r.right + Math.max(3, em * 0.18)
    for (let y = r.top + step / 2; y < r.bottom; y += step) {
      const c = document.createElementNS(SVG, 'circle')
      c.setAttribute('cx', x.toFixed(1))
      c.setAttribute('cy', y.toFixed(1))
      c.setAttribute('r', radius.toFixed(1))
      g.append(c)
    }
  }
  return g
}

/**
 * 竖排时的细线、水波：画在字的右边（::highlight 的下划线竖排只肯画在左边，和圈点同一个毛病，2026-11-09 一起挪到右边）。
 * 一列一道，跟着声音变粗变细的是 stroke-width（CSS 变量 --hx-ink，main.ts 的 setInk 每帧改它）；水波是一串正弦，越粗浪越高
 */
export function inkLine(rects: BoxRect[], options: { color?: string; wave?: boolean; ink?: string } = {}): SVGGElement {
  const g = document.createElementNS(SVG, 'g')
  g.setAttribute('fill', 'none')
  g.setAttribute('stroke', options.color ?? '#000')
  g.setAttribute('stroke-linecap', 'round')
  g.style.setProperty('stroke-width', INK_WIDTH)
  if (options.ink !== undefined) g.style.setProperty('--hx-ink', options.ink)
  for (const r of mergeLines(rects, true)) {
    if (r.width <= 0 || r.height <= 0) continue
    const x = r.right + Math.max(3, r.width * 0.22)
    const p = document.createElementNS(SVG, 'path')
    if (options.wave === true) {
      // 一个字一个来回，振幅随字号
      const amp = Math.max(1.2, r.width * 0.07)
      const step = r.width / 2
      let d = `M${x.toFixed(1)} ${r.top.toFixed(1)}`
      let side = 1
      for (let y = r.top; y < r.bottom; y += step) {
        const y2 = Math.min(r.bottom, y + step)
        d += `Q${(x + amp * side).toFixed(1)} ${((y + y2) / 2).toFixed(1)} ${x.toFixed(1)} ${y2.toFixed(1)}`
        side = -side
      }
      p.setAttribute('d', d)
    } else {
      p.setAttribute('d', `M${x.toFixed(1)} ${r.top.toFixed(1)}V${r.bottom.toFixed(1)}`)
    }
    g.append(p)
  }
  return g
}
