// SPDX-License-Identifier: AGPL-3.0-or-later
// 选中的字（没选就整篇）存成一个 MP3，放进这篇笔记的附件文件夹。做法照汉埙Reader Windows 版的「存成 MP3」
// （docs/specs/mp3-and-ai-history.md）和秦简OCR 的长文 MP3：按句子拼成每段约 1200 字、同一段一个音色，
// 一段一次请求，比朗读时一句一请求少五到十倍；每段失败等 2、5、15 秒各重试一次；
// 每段在 EdgeTts.synth 里已经按字的时间裁过前后的静音。MP3 本来就是一帧帧独立的，去掉每段开头的 ID3、首尾相接就是一个文件，不用任何音频库。
import { framesOf } from '../../vendor/hanxunreader/shared/tts/Audio'
import { sayable } from '../../vendor/hanxunreader/shared/tts/Sayable'
import type { Voiced } from '../edge/edge'
import type { Line } from '../script/markdown'
import type { Settings } from '../settings'
import { splitRate, voiceOf } from '../speak/narrator'

/** 一段最多这么多字（Edge 一次请求，转义以后约 3600 字节，留着余量） */
export const MP3_CHUNK = 1200
/** 这么多字以上先问一句（照秦简OCR） */
export const MP3_LONG = 20000
/** 一段失败以后等多久再试（毫秒），试完这几次还不行就停下报错 */
export const RETRY_MS = [2000, 5000, 15000]

export interface Part {
  text: string
  voice: string
}

/** 按句子拼段：同一个音色的句子挨着放进一段，满 MP3_CHUNK 换下一段；一句本身太长的单独一段 */
export function planParts(lines: Line[], s: Settings): Part[] {
  const out: Part[] = []
  for (const l of lines) {
    const text = sayable(l.text.trim())
    if (text === '') continue
    const voice = voiceOf(l, s)
    const last = out[out.length - 1]
    if (last && last.voice === voice && last.text.length + text.length + 1 <= MP3_CHUNK) last.text += `\n${text}`
    else out.push({ text, voice })
  }
  return out
}

/** 大概念多久（秒）：汉字每秒约 4.2 个，西文每秒约 2.6 个词，按语速折算（秦简OCR 的估法） */
export function estimateSecs(parts: Part[], rate: number): number {
  let secs = 0
  for (const p of parts) {
    const han = (p.text.match(/[㐀-鿿豈-﫿]/g) ?? []).length
    const words = (p.text.replace(/[㐀-鿿豈-﫿]/g, ' ').match(/[A-Za-zÀ-ɏЀ-ӿ]+/g) ?? []).length
    secs += han / 4.2 + words / 2.6
  }
  return Math.round(secs / Math.max(0.5, rate))
}

export const charsOf = (parts: Part[]): number => parts.reduce((n, p) => n + p.text.length, 0)

/** 几段 MP3 接成一个：每段只留它的音频帧（去掉开头的 ID3），首尾相接 */
export function joinMp3(parts: Uint8Array[]): Uint8Array {
  const pieces = parts.map((b) => {
    const frames = framesOf(b)
    if (frames.length === 0) return new Uint8Array(0)
    const last = frames[frames.length - 1]
    return b.subarray(frames[0].at, last.at + last.size)
  })
  const out = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of pieces) {
    out.set(p, at)
    at += p.length
  }
  return out
}

export interface MakeOptions {
  synth: (text: string, voice: string, rate: number) => Promise<Voiced>
  rate: number
  /** 第 done 段合成好了（一共 total 段） */
  onProgress?: (done: number, total: number) => void
  /** 有几段 Edge 念不出来、跳过了（一段都没跳就不叫） */
  onSkipped?: (n: number) => void
  /** 用户点了「停」 */
  cancelled?: () => boolean
  signal?: AbortSignal
  /** 等一会儿再试；测试里换成不等的 */
  sleep?: (ms: number) => Promise<void>
}

export class Cancelled extends Error {}

/** 一段段合成、接起来。每段失败按 RETRY_MS 重试，都不行抛最后那次的错 */
export async function makeMp3(parts: Part[], o: MakeOptions): Promise<Uint8Array> {
  const cancelled = () => o.signal?.aborted || o.cancelled?.()
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((resolve) => {
    const abort = () => {
      window.clearTimeout(timer)
      resolve()
    }
    const timer = window.setTimeout(() => {
      o.signal?.removeEventListener('abort', abort)
      resolve()
    }, ms)
    o.signal?.addEventListener('abort', abort, { once: true })
  }))
  const edgeRate = splitRate(o.rate).edge
  const done: Uint8Array[] = []
  for (const p of parts) {
    let audio: Uint8Array | null = null
    for (let k = 0; audio === null; k++) {
      if (cancelled()) throw new Cancelled()
      try {
        audio = (await o.synth(p.text, p.voice, edgeRate)).audio
      } catch (e) {
        if (cancelled()) throw new Cancelled()
        if (k >= RETRY_MS.length) throw e
        await sleep(RETRY_MS[k])
      }
    }
    if (cancelled()) throw new Cancelled()
    done.push(audio)
    o.onProgress?.(done.length, parts.length)
  }
  const skipped = done.filter((a) => a.length === 0).length
  if (skipped === done.length) throw new Error('no audio')
  if (skipped > 0) o.onSkipped?.(skipped)
  return joinMp3(done)
}
