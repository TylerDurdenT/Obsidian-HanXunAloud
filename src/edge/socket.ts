// SPDX-License-Identifier: AGPL-3.0-or-later
// Edge 朗读里联网的那一半：用 Node 的 WebSocket（ws 库）连一次、念一句、收齐音频就断。
// 浏览器、Obsidian 手机版里的 WebSocket 改不了 Origin，Edge 认不出是自己的朗读扩展就拒了，所以这个插件只给桌面版。
import WebSocket from 'ws'
// 出错的说明写成英文短词（HTTP 403、timeout），界面上由 i18n 包一层两种语言的话，诊断里原样给出
import { audioOf, NoAudio, parseHttpDate, pathOf, RouteError } from './protocol'

/** 一句合成好的结果：Edge 给的 MP3，和夹在中间的 audio.metadata 消息（每个字的时间，裁静音用） */
export interface Spoken {
  audio: Uint8Array
  metas: string[]
}

/** 连一次、发两条消息、收到 turn.end 为止。被拒时 RouteError 的 skew 是服务器减 nowSec。可以换成假的，测试不联网 */
export type Connect = (url: string, headers: Record<string, string>, messages: string[], nowSec: number, signal?: AbortSignal) => Promise<Spoken>

/** 握手多久没回就算这一种连不上 */
const HANDSHAKE_MS = 8000
/** 连上以后一句话多久没念完就算断了 */
const TURN_MS = 30000
/** 被拒时服务器时间和本机差这么多秒以上，才当成时钟不准去校正 */
const SKEW_SEC = 60

export const connectWs: Connect = (url, headers, messages, nowSec, signal) =>
  new Promise<Spoken>((resolve, reject) => {
    signal?.throwIfAborted()
    const abort = () => finish(new Error('cancelled'))
    const chunks: Uint8Array[] = []
    const metas: string[] = []
    let done = false
    const finish = (err: Error | null) => {
      if (done) return
      done = true
      signal?.removeEventListener('abort', abort)
      window.clearTimeout(timer)
      try {
        ws.terminate()
      } catch {
        // 已经断了
      }
      if (err) reject(err)
      else {
        let n = 0
        for (const c of chunks) n += c.length
        const audio = new Uint8Array(n)
        let at = 0
        for (const c of chunks) {
          audio.set(c, at)
          at += c.length
        }
        if (n === 0) reject(new NoAudio())
        else resolve({ audio, metas })
      }
    }
    const ws = new WebSocket(url, { headers, handshakeTimeout: HANDSHAKE_MS, perMessageDeflate: false })
    const timer = window.setTimeout(() => finish(new RouteError('timeout')), TURN_MS)
    signal?.addEventListener('abort', abort, { once: true })
    ws.on('unexpected-response', (_req, res) => {
      const status = res.statusCode ?? 0
      let skew: number | null = null
      const server = parseHttpDate(String(res.headers['date'] ?? ''))
      if ((status === 401 || status === 403) && server !== null && Math.abs(server - nowSec) >= SKEW_SEC) skew = server - nowSec
      res.resume()
      finish(new RouteError(`HTTP ${status}`, skew))
    })
    ws.on('open', () => {
      for (const m of messages) ws.send(m)
    })
    ws.on('message', (data: WebSocket.RawData, isBinary: boolean) => {
      const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer)
      if (isBinary) {
        const a = audioOf(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength))
        if (a && a.length > 0) chunks.push(new Uint8Array(a))
        return
      }
      const text = buf.toString('utf8')
      const path = pathOf(text)
      if (path === 'audio.metadata') metas.push(text)
      else if (path === 'turn.end') finish(null)
    })
    ws.on('error', (e: Error) => finish(new RouteError(e.message || 'connect failed')))
    ws.on('close', (code: number) => finish(new RouteError(`closed early (${code})`)))
  })
