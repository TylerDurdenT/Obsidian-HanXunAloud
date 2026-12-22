// SPDX-License-Identifier: AGPL-3.0-or-later
// 合成一句：从上次连上的那种连法试起，三种转一圈，一圈都不通歇一秒再转（汉埙Reader 的 Fallback.ts 的 withRounds），
// 拿到的 MP3 按每个字的时间裁掉前后的静音（汉埙Reader 的 Audio.ts）。连上的是哪种、时钟差多少记下来，下一句先用。
import { EDGE_ROUNDS, ROUND_PAUSE_MS, withRounds } from '../../vendor/hanxunreader/shared/tts/Fallback'
import { Span, spanOf, trimSilence, wordsOf } from '../../vendor/hanxunreader/shared/tts/Audio'
import { configMessage, handshakeHeaders, NoAudio, randomId, ROUTES, RouteError, Sha256, ssmlMessage, tryRoutes, webSha256, wsUrl } from './protocol'
import { Connect, Spoken } from './socket'

export interface EdgeOptions {
  connect: Connect
  /** 上次连上的那种（设置里存着），第一次是 0 */
  route: number
  /** 连上的那种变了：调用的一方存进设置 */
  onRoute?: (route: number) => void
  sha?: Sha256
  /** 本机时间（Unix 秒），测试里钉住 */
  now?: () => number
  /** 一圈都不通时歇多久，测试里设 0 */
  pauseMs?: number
}

/** 合成好的一句：裁过静音的 MP3（Edge 念不出的是空的），和每个字从第几毫秒念到第几毫秒（墨线跟着它起伏，时间按裁之前的算，levelOf 自己对齐） */
export interface Voiced {
  audio: Uint8Array
  words: Span[]
}

/** 一种连法单独试一次的结果（设置页的「试试 Edge」和 npm run probe 用） */
export interface RouteReport {
  route: number
  ok: boolean
  ms: number
  bytes: number
  /** 拿到每个字的时间没有：没有的话裁不了静音，句子之间会多停一秒 */
  words: boolean
  error: string
}

export class EdgeTts {
  route: number
  skew = 0
  private readonly o: EdgeOptions
  private readonly sha: Sha256
  private readonly now: () => number

  constructor(o: EdgeOptions) {
    this.o = o
    this.route = o.route >= 0 && o.route < ROUTES.length ? o.route : 0
    this.sha = o.sha ?? webSha256
    this.now = o.now ?? (() => Math.floor(Date.now() / 1000))
  }

  /** 用第 route 种连法、按 skew 校过的时间念一次 */
  private async once(route: number, skew: number, text: string, voice: string, rate: number, signal?: AbortSignal): Promise<Spoken> {
    signal?.throwIfAborted()
    const t = this.now() + skew
    const url = await wsUrl(ROUTES[route], t, randomId(), this.sha)
    try {
      return await this.o.connect(url, handshakeHeaders(), [configMessage(), ssmlMessage(randomId(), text, voice, rate)], t, signal)
    } catch (e) {
      // 连的那一半拿校过的时间去比，换回「服务器减本机」：不然电脑后来自己对准了时间，偏差就在两头来回跳，再也连不上
      if (e instanceof RouteError && e.skew !== null) throw new RouteError(e.message, skew + e.skew)
      throw e
    }
  }

  /** 合成一句。都不通抛最后那一种的错；连得上、可是这几个字 Edge 念不出来的，给空的音频（再转一圈也一样） */
  async synth(text: string, voice: string, rate: number, signal?: AbortSignal): Promise<Voiced> {
    const got = await withRounds(EDGE_ROUNDS, this.o.pauseMs ?? ROUND_PAUSE_MS, async () => {
      let mute = false
      try {
        return await tryRoutes(this.route, this.skew, (i, skew) => this.once(i, skew, text, voice, rate, signal).catch((e: unknown) => {
          mute ||= e instanceof NoAudio
          throw e
        }))
      } catch (e) {
        if (mute) return null
        throw e
      }
    })
    if (!got) return { audio: new Uint8Array(0), words: [] }
    this.skew = got.skew
    if (got.route !== this.route) {
      this.route = got.route
      this.o.onRoute?.(got.route)
    }
    const span = spanOf(got.value.metas)
    const audio = trimSilence(got.value.audio, span)
    // 裁不了（认不出帧、太短）时音频还是从头开始，字的时间就对不上墨线了，不给
    return { audio, words: audio === got.value.audio ? [] : wordsOf(got.value.metas) }
  }

  /** 三种连法挨个单独试一次（时钟不准的校正一次），不改记住的那种 */
  async probe(text: string, voice: string): Promise<RouteReport[]> {
    const out: RouteReport[] = []
    for (let i = 0; i < ROUTES.length; i++) {
      const t0 = Date.now()
      try {
        let spoken: Spoken
        try {
          spoken = await this.once(i, this.skew, text, voice, 1)
        } catch (e) {
          if (!(e instanceof RouteError) || e.skew === null) throw e
          spoken = await this.once(i, e.skew, text, voice, 1)
        }
        out.push({ route: i, ok: true, ms: Date.now() - t0, bytes: spoken.audio.length, words: spanOf(spoken.metas) !== null, error: '' })
      } catch (e) {
        out.push({ route: i, ok: false, ms: Date.now() - t0, bytes: 0, words: false, error: e instanceof Error ? e.message : String(e) })
      }
    }
    return out
  }
}

/** 第几种连法写给人看：新地址 v2 / 老地址 v2 / 新地址 v1 */
export function routeName(i: number): string {
  const r = ROUTES[i]
  if (!r) return `#${i}`
  return `${r.host} · GEC v${r.gec}`
}
