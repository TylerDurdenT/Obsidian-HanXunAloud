// SPDX-License-Identifier: AGPL-3.0-or-later
// 一句句地念：正在放的这句后面最多先合成两句（汉埙Reader 的 AHEAD，秦简OCR 在后台合成整本书踩过坑），放完就扔；
// 每句按它自己的语言挑音色；句和句之间按句末的标点停一下（汉埙Reader 的 gapAfter）。
// 合成交给 EdgeTts，放声音用一个 <audio>：Obsidian 桌面版是 Chromium，倍速时不变调（preservesPitch）。
// Edge 连不上（转了两圈都不通）时换成系统的声音接着念，每念十句悄悄试一次 Edge，通了换回来（汉埙Reader 的 Fallback）；
// 系统一个声音都没有（有的 Linux）才停下报错。
import { levelOf, Span } from '../../vendor/hanxunreader/shared/tts/Audio'
import { Fallback } from '../../vendor/hanxunreader/shared/tts/Fallback'
import { sayable } from '../../vendor/hanxunreader/shared/tts/Sayable'
import { DEFAULT_GAP, gapAfter, voiceFor } from '../../vendor/hanxunreader/shared/tts/Voices'
import { levelAt, smoothLevel } from '../../vendor/hanxunreader/contracts/src/level'
import type { Voiced } from '../edge/edge'
import type { Line } from '../script/markdown'
import type { Settings } from '../settings'

/** 正在放的这句后面最多先合成几句 */
export const AHEAD = 2
/** 连着这么多句 Edge 都没给声音，就不是字的问题，当成 Edge 出了问题 */
const MUTE_MAX = 3
/** Edge 自己最快念到两倍，再快的那一截交给播放器 */
const EDGE_MAX = 2

export interface Synth {
  synth(text: string, voice: string, rate: number): Promise<Voiced>
}

export interface NarratorHooks {
  /** 开始念第 i 句（在 lines 里的下标） */
  onLine(i: number): void
  /** 念完了（finished 为 true：念到了这一次的最后一句），或者停了 */
  onEnd(finished?: boolean): void
  /** 出错停下了：Edge 连不上、系统也没有声音（synth），或者放不出来（play） */
  onError(kind: 'synth' | 'play', message: string): void
  onPause?(paused: boolean): void
  /** Edge 连不上、换成了系统的声音（system 为 true），或者又换回了 Edge */
  onSource?(system: boolean, message: string): void
}

export function voiceOf(line: Line, s: Settings): string {
  return voiceFor(line.lang, { zh: s.voiceZh, en: s.voiceEn }, {})
}

/** 用户选的语速拆成两半：交给 Edge 的（最多两倍）和播放器的倍速 */
export function splitRate(rate: number): { edge: number; player: number } {
  const edge = Math.min(rate, EDGE_MAX)
  return { edge, player: rate / edge }
}

/** 系统朗读要的语言写法：zh → zh-CN，en → en-US，别的原样 */
function bcp47(lang: string): string {
  return lang === 'zh' ? 'zh-CN' : lang === 'en' ? 'en-US' : lang
}

function systemVoices(): boolean {
  return typeof speechSynthesis !== 'undefined' && speechSynthesis.getVoices().length > 0
}

export class Narrator {
  lines: Line[] = []
  cur = -1
  paused = false
  /** 这一句是系统的声音在念 */
  system = false
  /** 这一次读的是第 first 句到第 stopAt 句之前（选中的那一段，或者从光标到篇末） */
  first = 0
  stopAt = 0
  private run = 0
  private readonly audio: HTMLAudioElement
  private readonly made = new Map<number, Promise<Voiced>>()
  private readonly fallback = new Fallback()
  private url: string | null = null
  private preparing = false
  /** 连着几句没有声音了 */
  private mute = 0
  private gapTimer: number | null = null
  /** 这一句平滑过的音量（墨线用），和放这句时播放器的倍速 */
  private smooth: number[] = []
  private speed = 1
  private utter: SpeechSynthesisUtterance | null = null

  constructor(
    private readonly tts: Synth,
    private readonly settings: () => Settings,
    private readonly hooks: NarratorHooks,
  ) {
    this.audio = new Audio()
    this.audio.preservesPitch = true
    this.audio.addEventListener('ended', () => this.afterLine())
  }

  get active(): boolean {
    return this.cur >= 0
  }

  /** 从第 from 句念到第 to 句之前 */
  start(lines: Line[], from: number, to: number = lines.length): void {
    this.stop(false)
    this.lines = lines
    this.first = Math.max(0, from)
    this.stopAt = Math.min(to, lines.length)
    this.paused = false
    this.fallback.reset()
    this.mute = 0
    // Chromium 第一次问有哪些声音总是空的，问过才去取：先问一声，断网要换过去时就有了
    systemVoices()
    this.run++
    void this.play(this.first)
  }

  /** 跳到第 i 句念（播放条上的上一句、下一句、点进度条） */
  jump(i: number): void {
    if (!this.active) return
    const to = Math.max(this.first, Math.min(i, this.stopAt - 1))
    this.halt()
    this.run++
    if (this.paused) {
      this.paused = false
      this.hooks.onPause?.(false)
    }
    void this.play(to)
  }

  /** 语速、音色改了：后面先合成好的几句作废，下一句起按新的来；正在放的这句只改播放器的倍速 */
  refresh(): void {
    for (const k of [...this.made.keys()]) if (k > this.cur) this.made.delete(k)
    if (!this.system && this.active) {
      this.speed = splitRate(this.settings().rate).player
      this.audio.playbackRate = this.speed
    }
  }

  pause(): void {
    if (!this.active || this.paused) return
    this.paused = true
    if (this.system) speechSynthesis.pause()
    else this.audio.pause()
    this.hooks.onPause?.(true)
  }

  resume(): void {
    if (!this.active || !this.paused) return
    this.paused = false
    this.hooks.onPause?.(false)
    if (this.preparing || this.gapTimer !== null) return
    if (this.system) {
      if (this.utter) speechSynthesis.resume()
      else this.afterLine()
    } else if (this.audio.src && !this.audio.ended) {
      void this.playAudio(this.run)
    } else {
      this.afterLine()
    }
  }

  stop(notify = true, finished = false): void {
    const was = this.active
    this.run++
    this.cur = -1
    this.paused = false
    this.halt()
    this.made.clear()
    if (was && notify) this.hooks.onEnd(finished)
  }

  /** 这一刻墨线该有多高（0～1）。起伏设成 0 时一直是一半；没有字的时间（系统的声音、裁不了静音的）时按起伏那一档慢慢一起一伏 */
  level(nowMs: number): number {
    if (!this.active || this.paused) return 0
    const pace = this.settings().inkPace
    if (pace <= 0) return 0.5
    if (this.smooth.length === 0) return 0.5 + 0.05 * pace * Math.sin(nowMs / (900 - 100 * pace))
    return levelAt(this.smooth, (this.audio.currentTime * 1000) / this.speed)
  }

  /** 停下手上的声音，不动念到第几句 */
  private halt(): void {
    if (this.gapTimer !== null) window.clearTimeout(this.gapTimer)
    this.gapTimer = null
    this.preparing = false
    this.audio.pause()
    this.audio.removeAttribute('src')
    this.freeUrl()
    if (this.utter) {
      this.utter.onend = null
      this.utter.onerror = null
      this.utter = null
      speechSynthesis.cancel()
    }
    this.smooth = []
  }

  private freeUrl(): void {
    if (this.url) URL.revokeObjectURL(this.url)
    this.url = null
  }

  private make(i: number): Promise<Voiced> {
    let p = this.made.get(i)
    if (!p) {
      const s = this.settings()
      const line = this.lines[i]
      p = this.tts.synth(sayable(line.text), voiceOf(line, s), splitRate(s.rate).edge)
      const made = p
      this.made.set(i, made)
      // 先合成的那几句出错时扔掉，轮到它再试一次：网断一下又好了，不该拿那时候的错换成系统的声音
      made.catch(() => {
        if (this.made.get(i) === made) this.made.delete(i)
      })
    }
    return p
  }

  private async play(i: number): Promise<void> {
    const run = this.run
    if (i >= this.stopAt) {
      this.stop(true, true)
      return
    }
    this.cur = i
    for (const k of [...this.made.keys()]) if (k < i) this.made.delete(k)
    if (this.fallback.fellBack) {
      this.speakSystem(i, run)
      return
    }
    for (let k = i; k < Math.min(i + 1 + AHEAD, this.stopAt); k++) void this.make(k)
    this.preparing = true
    this.system = false
    let voiced: Voiced
    try {
      voiced = await this.make(i)
      if (run === this.run) this.mute = voiced.audio.length > 0 ? 0 : this.mute + 1
      if (this.mute >= MUTE_MAX) throw new Error('no audio')
    } catch (e) {
      if (run !== this.run) return
      this.preparing = false
      const msg = e instanceof Error ? e.message : String(e)
      if (systemVoices()) {
        this.fallback.fell()
        this.made.clear()
        this.hooks.onSource?.(true, msg)
        this.speakSystem(i, run)
      } else {
        this.stop(false)
        this.hooks.onError('synth', msg)
      }
      return
    }
    if (run !== this.run) return
    this.preparing = false
    if (voiced.audio.length === 0) {
      // Edge 念不出这几个字：跳过去接着念
      this.audio.removeAttribute('src')
      this.smooth = []
      this.hooks.onLine(i)
      this.afterLine()
      return
    }
    this.freeUrl()
    this.url = URL.createObjectURL(new Blob([voiced.audio as BlobPart], { type: 'audio/mpeg' }))
    this.audio.src = this.url
    this.speed = splitRate(this.settings().rate).player
    this.audio.playbackRate = this.speed
    this.smooth = smoothOf(voiced.words, this.speed, this.settings().inkPace)
    this.hooks.onLine(i)
    if (!this.paused) await this.playAudio(run)
  }

  private async playAudio(run: number): Promise<void> {
    try {
      await this.audio.play()
    } catch (e) {
      if (run !== this.run || this.paused || (e instanceof Error && e.name === 'AbortError')) return
      this.stop(false)
      this.hooks.onError('play', e instanceof Error ? e.message : String(e))
    }
  }

  /** Edge 连不上时用系统的声音念第 i 句；每十句顺手试一次 Edge，通了下一句换回去 */
  private speakSystem(i: number, run: number): void {
    const line = this.lines[i]
    if (this.fallback.shouldProbe(false)) {
      const s = this.settings()
      this.tts.synth(sayable(line.text), voiceOf(line, s), splitRate(s.rate).edge).then(
        (v) => {
          if (run === this.run && this.fallback.probed(v.audio.length > 0)) this.hooks.onSource?.(false, '')
        },
        () => { if (run === this.run) this.fallback.probed(false) },
      )
    }
    this.system = true
    this.smooth = []
    const u = new SpeechSynthesisUtterance(sayable(line.text))
    u.lang = bcp47(line.lang)
    u.rate = Math.max(0.1, Math.min(10, this.settings().rate))
    const done = () => {
      if (this.utter === u) {
        this.utter = null
        this.afterLine()
      }
    }
    u.onend = done
    u.onerror = done
    this.utter = u
    this.hooks.onLine(i)
    speechSynthesis.speak(u)
    // 两句之间暂停过的话，Chromium 那边还停着，新来的这句会一直排着不念；它要手上有一句才肯接着，所以放在 speak 后面
    if (this.paused) speechSynthesis.pause()
    else speechSynthesis.resume()
  }

  /** 一句放完：按句末停一下，再念下一句 */
  private afterLine(): void {
    if (!this.active || this.paused) return
    const line = this.lines[this.cur]
    const ms = line ? gapAfter(DEFAULT_GAP, this.settings().rate, line.text) * 1000 : 0
    const run = this.run
    this.gapTimer = window.setTimeout(() => {
      this.gapTimer = null
      if (run === this.run && !this.paused) void this.play(this.cur + 1)
    }, ms)
  }
}

/** 一句的「音量」：Edge 报的每个字的时间凑出来（汉埙Reader 鸿蒙版的做法），再快起慢落地抹平 */
function smoothOf(words: Span[], speed: number, pace: number): number[] {
  return words.length === 0 || pace <= 0 ? [] : smoothLevel(levelOf(words, speed), pace)
}
