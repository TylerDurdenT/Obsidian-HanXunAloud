// SPDX-License-Identifier: AGPL-3.0-or-later
// 播放条：念的时候浮在这篇笔记底下正中的一颗胶囊，样子照汉埙Reader 的「声与纸」（docs/specs/visual-language.md）。
// 一屏只亮一方印：中间那方陶土色的「埙」就是播放、暂停键，念着时是盖下去的实印，暂停时退成描边；印的下沿一道细墨线
// 跟着声音起伏（Edge 报的每个字的时间凑出来的音量，快起慢落）。两边是上一句、下一句；进度那一道点哪跳到哪句；
// 正文里念到那句的墨线粗细交给 act.ink，由插件设在念到那句附近（设在 body 上整个窗口都要重算样式，长笔记会卡）。
// 语速点开是一把尺（0.5～3、每格 0.05，拖的时候只预览、松手才换）和四颗常用的；再往右存成 MP3、停。
import { setIcon } from 'obsidian'
import { RATE_MAX, RATE_MIN, RATE_STEP, snapRate } from '../../vendor/hanxunreader/shared/tts/Voices'
import { t } from '../i18n'
import { GLYPH_PATH } from './icon'

export interface BarActions {
  toggle(): void
  prev(): void
  next(): void
  jump(i: number): void
  stop(): void
  exportMp3(): void
  setRate(rate: number): void
  /** 「记」：把正在念的这句（和前一句）标成高亮；没标上给 false，印就不盖 */
  mark(): boolean
  /** 「定位」：滚到念到的那句（念的时候不自己跟着滚） */
  locate(): void
  /** 这一刻的音量（0～1），交给正文里那句的墨线；画在哪由调用的一方定 */
  ink(v: number): void
  /** 第 i 句念的字（进度条上停着时提示用） */
  textOf(i: number): string
  /** 上一章、下一章（这篇里最大的两级标题），下一篇（朗读列表），打开朗读列表 */
  prevChapter(): void
  nextChapter(): void
  nextNote(): void
  openList(): void
}

export interface BarState {
  /** 正在念第几句（在整篇的朗读稿里），这一次读的范围 [first, end) */
  cur: number
  first: number
  end: number
  paused: boolean
  system: boolean
  rate: number
  /** 这篇笔记的名字 */
  title: string
  /** 这篇有没有章（标题）：没有就不摆上一章、下一章 */
  chapters: boolean
  /** 从朗读列表念的：第几篇（从 0 数）、一共几篇；不是从列表念的为 null */
  list: { at: number; n: number } | null
}

const QUICK_RATES = [1, 1.25, 1.5, 2]
/** 句子不超过这么多，进度条画成一排竹简 */
const MAX_SLIPS = 60
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function rateLabel(rate: number): string {
  return `${(Math.round(rate * 100) / 100).toString()}×`
}

export class PlayBar {
  readonly el: HTMLElement
  private readonly seal: HTMLButtonElement
  private readonly ink: HTMLElement
  private readonly fill: HTMLElement
  private readonly track: HTMLElement
  private readonly count: HTMLElement
  private readonly speed: HTMLButtonElement
  private readonly tag: HTMLElement
  private readonly ji: HTMLButtonElement
  private readonly chapterBtns: HTMLButtonElement[]
  private readonly nextNoteBtn: HTMLButtonElement
  private readonly listBtn: HTMLButtonElement
  /** 进度条按句子分成一枚枚竹简（句子不多时），记着上次画的是几枚 */
  private slips: HTMLElement[] = []
  private hoverAt = -1
  private panel: HTMLElement | null = null
  private state: BarState | null = null
  private frame = 0

  constructor(private readonly act: BarActions, private readonly level: (nowMs: number) => number) {
    const el = (this.el = createDiv({ cls: 'hanxun-aloud-bar' }))
    el.setAttribute('role', 'toolbar')
    el.setAttribute('aria-label', t('name'))
    const button = (cls: string, icon: string, label: string, f: () => void) => {
      const b = el.createEl('button', { cls: `hanxun-aloud-btn clickable-icon ${cls}` })
      setIcon(b, icon)
      b.setAttribute('aria-label', label)
      b.addEventListener('click', f)
      return b
    }
    // 上一章在上一句外面、下一章在下一句外面：句子是小步，章是大步（没有标题的笔记不摆）
    const prevChapter = button('hx-chapter hx-chapter-prev', 'chevrons-left', t('barPrevChapter'), () => act.prevChapter())
    button('hx-prev', 'skip-back', t('barPrev'), () => act.prev())

    this.seal = el.createEl('button', { cls: 'hanxun-aloud-seal' })
    this.seal.addEventListener('click', () => act.toggle())
    const svg = this.seal.createSvg('svg', { attr: { viewBox: '0 0 80 80', 'aria-hidden': 'true' } })
    svg.createSvg('rect', { attr: { x: 3, y: 3, width: 74, height: 74, rx: 9, class: 'hx-seal-face' } })
    svg.createSvg('path', { attr: { d: GLYPH_PATH, class: 'hx-seal-glyph' } })
    this.ink = this.seal.createDiv({ cls: 'hanxun-aloud-ink' })

    button('hx-next', 'skip-forward', t('barNext'), () => act.next())
    const nextChapter = button('hx-chapter hx-chapter-next', 'chevrons-right', t('barNextChapter'), () => act.nextChapter())
    this.chapterBtns = [prevChapter, nextChapter]

    // 「记」：一方描边的小印，点了盖一下（陶土色填满、缩一下、退回描边），同时一声很轻的埙音（汉埙阅读的「记」）
    this.ji = el.createEl('button', { cls: 'hanxun-aloud-ji', text: '记' })
    this.ji.setAttribute('aria-label', t('barMark'))
    this.ji.addEventListener('click', () => {
      if (act.mark()) this.stamp()
    })

    const progress = el.createDiv({ cls: 'hanxun-aloud-progress' })
    this.track = progress.createDiv({ cls: 'hx-track' })
    this.fill = this.track.createDiv({ cls: 'hx-fill' })
    this.track.setAttribute('aria-label', t('barJump'))
    this.track.addEventListener('click', (e) => this.onTrack(e))
    this.track.addEventListener('mousemove', (e) => this.onHover(e))
    this.track.addEventListener('mouseleave', () => {
      this.hoverAt = -1
      this.track.setAttribute('aria-label', t('barJump'))
    })
    this.count = progress.createDiv({ cls: 'hx-count' })
    this.tag = progress.createDiv({ cls: 'hx-tag', text: t('barSystem') })
    this.tag.setAttribute('aria-label', t('barSystemDesc'))

    this.speed = el.createEl('button', { cls: 'hanxun-aloud-speed' })
    this.speed.setAttribute('aria-label', t('setRate'))
    this.speed.addEventListener('click', (e) => {
      e.stopPropagation()
      this.togglePanel()
    })
    // 从列表念的时候才有「下一篇」；列表那颗一直在，点开右边栏的朗读列表
    this.nextNoteBtn = button('hx-next-note', 'list-end', t('barNextNote'), () => act.nextNote())
    this.listBtn = button('hx-list', 'list-music', t('barList'), () => act.openList())
    button('hx-locate', 'locate-fixed', t('barLocate'), () => act.locate())
    button('hx-mp3', 'file-audio', t('barMp3'), () => act.exportMp3())
    button('hx-stop', 'square', t('cmdStop'), () => act.stop())
  }

  /** 挂到这篇笔记的视图底下，开始画墨线 */
  mount(host: HTMLElement): void {
    if (this.el.parentElement !== host) {
      this.el.parentElement?.removeClass('hanxun-aloud-bar-host')
      host.appendChild(this.el)
    }
    // 播放条要贴着这个框定位；挂的时候给框加个类，不用 :has（审核提醒：整页的选择器会跟着重算）
    host.addClass('hanxun-aloud-bar-host')
    if (!this.frame) this.frame = window.requestAnimationFrame((ts) => this.tick(ts))
  }

  unmount(): void {
    this.closePanel()
    this.el.parentElement?.removeClass('hanxun-aloud-bar-host')
    this.el.detach()
    if (this.frame) window.cancelAnimationFrame(this.frame)
    this.frame = 0
  }

  update(s: BarState): void {
    this.state = s
    const n = Math.max(1, s.end - s.first)
    const k = Math.min(n, Math.max(1, s.cur - s.first + 1))
    this.fill.style.width = `${(k / n) * 100}%`
    this.drawSlips(n, k)
    this.count.setText(`${k} / ${n}`)
    this.el.toggleClass('is-paused', s.paused)
    this.seal.setAttribute('aria-label', `${t(s.paused ? 'barPlay' : 'barPause')} · ${s.title}`)
    this.tag.toggleClass('is-hidden', !s.system)
    this.speed.setText(rateLabel(s.rate))
    for (const b of this.chapterBtns) b.toggleClass('is-hidden', !s.chapters)
    this.nextNoteBtn.toggleClass('is-hidden', !s.list || s.list.at + 1 >= s.list.n)
    this.listBtn.toggleClass('is-active', !!s.list)
    this.listBtn.setAttribute('aria-label', s.list ? t('barListAt', s.list.at + 1, s.list.n) : t('barList'))
  }

  /** 盖一下「记」：陶土色填满、缩一下、退回描边 */
  stamp(): void {
    this.ji.removeClass('is-stamping')
    void this.ji.offsetWidth
    this.ji.addClass('is-stamping')
  }

  /** 句子不多（不超过 MAX_SLIPS 句）时，进度条是一排竹简，一句一枚：念过的墨色、正在念的那枚深一点、没念的浅；多了就是一道细线 */
  private drawSlips(n: number, k: number): void {
    const on = n <= MAX_SLIPS
    this.track.toggleClass('is-slips', on)
    if (!on) {
      for (const sl of this.slips) sl.detach()
      this.slips = []
      return
    }
    if (this.slips.length !== n) {
      for (const sl of this.slips) sl.detach()
      this.slips = Array.from({ length: n }, () => this.track.createDiv({ cls: 'hx-slip' }))
    }
    this.slips.forEach((sl, i) => {
      sl.toggleClass('is-read', i < k - 1)
      sl.toggleClass('is-now', i === k - 1)
    })
  }

  private indexAt(e: MouseEvent): number {
    const s = this.state
    if (!s) return -1
    const r = this.track.getBoundingClientRect()
    const x = Math.min(0.999, Math.max(0, (e.clientX - r.left) / Math.max(1, r.width)))
    return s.first + Math.floor(x * (s.end - s.first))
  }

  private onTrack(e: MouseEvent): void {
    const i = this.indexAt(e)
    if (i >= 0) this.act.jump(i)
  }

  /** 停在进度条上：提示那一句开头的几个字，点下去就从那里念 */
  private onHover(e: MouseEvent): void {
    const i = this.indexAt(e)
    if (i < 0 || i === this.hoverAt) return
    this.hoverAt = i
    const text = [...this.act.textOf(i)]
    this.track.setAttribute('aria-label', text.length > 24 ? `${text.slice(0, 24).join('')}…` : text.join(''))
  }

  /** 每一帧：印下沿那道线和正文里念到那句的下划线跟着声音变粗变细（减少动态效果时静着） */
  private tick(ts: number): void {
    const v = reducedMotion() ? 0.5 : this.level(ts)
    // 暂停时印下沿那道线收成一小截、淡下去（以前用 CSS 的 !important 盖，审核提醒别用）
    const paused = this.state?.paused ?? false
    this.ink.style.transform = paused ? 'scaleX(0.35)' : `scaleX(${(0.35 + 0.65 * v).toFixed(3)})`
    this.ink.style.opacity = paused ? '0.2' : (0.45 + 0.55 * v).toFixed(3)
    if (!this.state?.paused) this.act.ink(v)
    this.frame = window.requestAnimationFrame((n) => this.tick(n))
  }

  private togglePanel(): void {
    if (this.panel) this.closePanel()
    else this.openPanel()
  }

  /** 语速面板：一把尺，底下四颗常用的；点面板外面任何地方先收起来 */
  private openPanel(): void {
    const s = this.state
    if (!s) return
    const panel = (this.panel = this.el.createDiv({ cls: 'hanxun-aloud-panel' }))
    panel.addEventListener('click', (e) => e.stopPropagation())
    const now = panel.createDiv({ cls: 'hx-now', text: rateLabel(s.rate) })
    const ruler = panel.createEl('input', { type: 'range', cls: 'hx-ruler' })
    ruler.min = String(RATE_MIN)
    ruler.max = String(RATE_MAX)
    ruler.step = String(RATE_STEP)
    ruler.value = String(s.rate)
    ruler.setAttribute('aria-label', t('setRate'))
    ruler.addEventListener('input', () => now.setText(rateLabel(Number(ruler.value))))
    ruler.addEventListener('change', () => this.act.setRate(snapRate(Number(ruler.value))))
    const marks = panel.createDiv({ cls: 'hx-marks' })
    for (const m of ['0.5', '1', '1.5', '2', '2.5', '3']) marks.createSpan({ text: m })
    const quick = panel.createDiv({ cls: 'hx-quick' })
    for (const r of QUICK_RATES) {
      const b = quick.createEl('button', { text: rateLabel(r) })
      b.toggleClass('is-active', Math.abs(r - s.rate) < 0.001)
      b.addEventListener('click', () => {
        this.act.setRate(r)
        this.closePanel()
      })
    }
    window.setTimeout(() => {
      if (this.panel === panel) panel.doc.addEventListener('click', this.outside)
    }, 0)
  }

  private readonly outside = () => this.closePanel()

  private closePanel(): void {
    this.el.doc.removeEventListener('click', this.outside)
    this.panel?.detach()
    this.panel = null
  }
}
