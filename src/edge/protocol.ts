// SPDX-License-Identifier: AGPL-3.0-or-later
// Edge 朗读里和网络无关的那一半：三种连法、地址、握手的头、发过去的两条消息、收回来的帧怎么拆、被拒时怎么换。
// 照汉埙Reader Windows 版的 tauri/host/src/edge.rs（同一个作者、AGPL）逐条写成 TypeScript，它的测试也照搬到
// test/protocol.test.ts。为什么是这三种、这个顺序，见汉埙Reader 的 docs/notes/edge-tts-protocol.md。
import { TRUSTED_TOKEN, v1Input, v1Token, v2Input, v2Token } from '../../vendor/hanxunreader/shared/tts/Gec'

/** 装成哪一版 Edge（Sec-MS-GEC-Version 和 User-Agent 里写的） */
export const CHROMIUM = '143.0.3650.75'
/** Edge 浏览器朗读扩展的 Origin。浏览器里的 WebSocket 改不了它，所以只能在桌面版用 Node 连 */
export const ORIGIN = 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold'

/** 一种连法：地址、令牌放在哪个参数里、Sec-MS-GEC 用第几版 */
export interface Route {
  host: string
  path: string
  key: string
  gec: 1 | 2
}

const NEW_HOST = 'api.msedgeservices.com'
const NEW_PATH = '/tts/cognitiveservices/websocket/v1'
const OLD_HOST = 'speech.platform.bing.com'
const OLD_PATH = '/consumer/speech/synthesize/readaloud/edge/v1'

/**
 * 按顺序试，出任何错都换下一种，连上的那种记下来下次先试（和汉埙Reader、秦简OCR 一样）。顺序照 Readest：
 * 新地址加第 2 版是 Edge 自己现在的连法；新地址经过会加头的代理时回空的 HTTP 200，这时老地址加第 2 版还通；新地址加第 1 版放最后。
 * 这张表的下标存在设置里（edgeRoute），只能往后加，不能挪
 */
export const ROUTES: readonly Route[] = [
  { host: NEW_HOST, path: NEW_PATH, key: 'Ocp-Apim-Subscription-Key', gec: 2 },
  { host: OLD_HOST, path: OLD_PATH, key: 'TrustedClientToken', gec: 2 },
  { host: NEW_HOST, path: NEW_PATH, key: 'Ocp-Apim-Subscription-Key', gec: 1 },
]

/** 算 SHA-256 的办法由调用的一方给：Obsidian 里和 Node 里都用 WebCrypto */
export type Sha256 = (data: Uint8Array) => Promise<Uint8Array>

export const webSha256: Sha256 = async (data) => new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(data)))

/** 这一刻的 Sec-MS-GEC 令牌 */
export async function gecToken(version: 1 | 2, unixSec: number, sha: Sha256): Promise<string> {
  if (version === 2) {
    const data = v2Input(unixSec)
    return v2Token(data, await sha(data))
  }
  return v1Token(await sha(v1Input(unixSec)))
}

/** 连接的地址。conn 是这次连接的 id（32 位十六进制） */
export async function wsUrl(r: Route, unixSec: number, conn: string, sha: Sha256): Promise<string> {
  const gec = await gecToken(r.gec, unixSec, sha)
  return `wss://${r.host}${r.path}?${r.key}=${TRUSTED_TOKEN}&ConnectionId=${conn}&Sec-MS-GEC=${gec}&Sec-MS-GEC-Version=${r.gec}-${CHROMIUM}`
}

/** 握手带的头：Origin 和 User-Agent 一起装成 Edge 浏览器的朗读扩展 */
export function handshakeHeaders(): Record<string, string> {
  const major = CHROMIUM.split('.')[0]
  return {
    Origin: ORIGIN,
    'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36 Edg/${major}.0.0.0`,
    Pragma: 'no-cache',
    'Cache-Control': 'no-cache',
  }
}

/** 第一条：要 24 kHz 单声道 MP3，要每个字的时间（裁前后的静音用） */
export function configMessage(): string {
  return 'Content-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n' +
    '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false",' +
    '"wordBoundaryEnabled":"true"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}'
}

function escapeXml(s: string): string {
  let o = ''
  for (const c of s) {
    const u = c.codePointAt(0)!
    if (c === '&') o += '&amp;'
    else if (c === '<') o += '&lt;'
    else if (c === '>') o += '&gt;'
    else if (u < 0x20 && c !== '\n' && c !== '\t' && c !== '\r') o += ' '
    else o += c
  }
  return o
}

/** 语速倍数（1.15）写成 Edge 的写法（+15%） */
export function rateOf(rate: number): string {
  const pct = Math.round((rate - 1) * 100)
  return pct >= 0 ? `+${pct}%` : `${pct}%`
}

/** 第二条：要念的这句。request 是这次请求的 id（32 位十六进制）。音色名的前两节（zh-CN、fil-PH）就是它的语言 */
export function ssmlMessage(request: string, text: string, voice: string, rate: number): string {
  const lang = voice.split('-').slice(0, 2).join('-')
  return `X-RequestId:${request}\r\nContent-Type:application/ssml+xml\r\nPath:ssml\r\n\r\n` +
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}">` +
    `<voice name="${escapeXml(voice)}"><prosody rate="${rateOf(rate)}" pitch="+0Hz" volume="+0%">${escapeXml(text)}</prosody></voice></speak>`
}

/** 收到的一帧二进制：开头两个字节是头的长度，头里写着 Path:audio 的才是音频 */
export function audioOf(frame: Uint8Array): Uint8Array | null {
  if (frame.length < 2) return null
  const hl = (frame[0] << 8) | frame[1]
  if (hl + 2 > frame.length) return null
  const head = new TextDecoder().decode(frame.subarray(2, 2 + hl))
  return head.includes('Path:audio') ? frame.subarray(2 + hl) : null
}

/** 文字帧的 Path（turn.end、audio.metadata……） */
export function pathOf(message: string): string {
  const m = /^Path:([^\r\n]*)/m.exec(message)
  return m ? m[1].trim() : ''
}

/** 握手被拒时响应头里的 Date（"Mon, 29 Sep 2026 01:02:03 GMT"），换成 Unix 秒；坏的给 null */
export function parseHttpDate(s: string): number | null {
  const ms = Date.parse(s)
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null
}

/** 一种连法这次没成 */
export class RouteError extends Error {
  /** 被拒、而且服务器时间和这次用的时间差了一分钟以上时，该用的偏差（服务器减本机的秒数）：校正一次再试同一种 */
  readonly skew: number | null
  constructor(message: string, skew: number | null = null) {
    super(message)
    this.skew = skew
  }
}

/** 连上了、也念完了，可是一点声音都没给：这几个字这个音色念不出来（音标、亚美尼亚文、生僻符号……） */
export class NoAudio extends RouteError {
  constructor() {
    super('no audio')
  }
}

/**
 * 从第 start 种连法试起，不管哪种失败都换下一种，转一圈。skew 是现在用的时钟偏差；被拒而且时间对不上时校正一次再试同一种。
 * 返回连上的是第几种、用的偏差和结果；都不通抛最后一种的错
 */
export async function tryRoutes<T>(
  start: number,
  skew: number,
  f: (route: number, skew: number) => Promise<T>,
): Promise<{ route: number; skew: number; value: T }> {
  const n = ROUTES.length
  let last: Error = new Error('no route tried')
  for (let k = 0; k < n; k++) {
    const i = (((start + k) % n) + n) % n
    let triedSkew = false
    for (;;) {
      try {
        return { route: i, skew, value: await f(i, skew) }
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e))
        if (err instanceof RouteError && err.skew !== null && !triedSkew) {
          triedSkew = true
          skew = err.skew
          continue
        }
        last = err
        break
      }
    }
  }
  throw last
}

/** 32 位十六进制的随机 id（连接、请求用） */
export function randomId(): string {
  const b = new Uint8Array(16)
  crypto.getRandomValues(b)
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}
