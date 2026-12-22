// SPDX-License-Identifier: AGPL-3.0-or-later
// 联网的那一半对着本机起的一个假 Edge 测：握手带没带 Origin、两条消息发没发、音频和每个字的时间收没收齐、
// 被拒时能不能看出时钟不准。云端连不上真的 Edge（代理会改握手），真的连法要作者在自己电脑上跑 npm run probe
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, IncomingMessage } from 'node:http'
import { AddressInfo } from 'node:net'
import { WebSocketServer } from 'ws'
import { connectWs } from '../src/edge/socket'
import { handshakeHeaders, NoAudio, ORIGIN, RouteError } from '../src/edge/protocol'

// socket.ts 用 window.setTimeout，Node 里先补上 window
;(globalThis as Record<string, unknown>)['window'] = globalThis

function frame(head: string, body: number[]): Buffer {
  const h = Buffer.from(head)
  return Buffer.concat([Buffer.from([h.length >> 8, h.length & 255]), h, Buffer.from(body)])
}

async function fakeEdge(onUpgrade: (req: IncomingMessage) => number | null, silent = false) {
  const http = createServer()
  const wss = new WebSocketServer({ noServer: true })
  const got: { origin?: string; messages: string[] } = { messages: [] }
  http.on('upgrade', (req, socket, head) => {
    const refuse = onUpgrade(req)
    if (refuse !== null) {
      socket.end(`HTTP/1.1 ${refuse} Nope\r\nDate: Tue, 13 Oct 2026 10:40:00 GMT\r\nContent-Length: 0\r\n\r\n`)
      return
    }
    got.origin = req.headers.origin
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('message', (m) => {
        got.messages.push(m.toString())
        if (got.messages.length < 2) return
        if (silent) {
          ws.send('Path:turn.end\r\n\r\n{}')
          return
        }
        ws.send('Path:audio.metadata\r\n\r\n{"Metadata":[{"Type":"WordBoundary","Data":{"Offset":2000000,"Duration":3000000}}]}')
        ws.send(frame('Path:audio\r\n', [1, 2]))
        ws.send(frame('Path:audio\r\n', [3]))
        ws.send('Path:turn.end\r\n\r\n{}')
      })
    })
  })
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r))
  const port = (http.address() as AddressInfo).port
  return { url: `ws://127.0.0.1:${port}/x`, got, close: () => { wss.close(); http.close() } }
}

test('带着 Edge 扩展的 Origin 握手，发两条消息，收齐音频和每个字的时间', async () => {
  const edge = await fakeEdge(() => null)
  try {
    const r = await connectWs(edge.url, handshakeHeaders(), ['config', 'ssml'], 0)
    assert.equal(edge.got.origin, ORIGIN)
    assert.deepEqual(edge.got.messages, ['config', 'ssml'])
    assert.deepEqual(Array.from(r.audio), [1, 2, 3])
    assert.equal(r.metas.length, 1)
  } finally {
    edge.close()
  }
})

test('被拒（403）时服务器时间差得多就带上偏差，差得少只报状态码', async () => {
  const edge = await fakeEdge(() => 403)
  try {
    const far = await connectWs(edge.url, handshakeHeaders(), ['a', 'b'], 1_791_888_000 - 600).catch((e) => e)
    assert.ok(far instanceof RouteError)
    assert.equal(far.skew, 600)
    const near = await connectWs(edge.url, handshakeHeaders(), ['a', 'b'], 1_791_888_000 - 5).catch((e) => e)
    assert.equal(near.skew, null)
    assert.equal(near.message, 'HTTP 403')
  } finally {
    edge.close()
  }
})

test('握手回了 200 不升级（2026-10-28 那次的样子）算这一种连不上', async () => {
  const edge = await fakeEdge(() => 200)
  try {
    const e = await connectWs(edge.url, handshakeHeaders(), ['a', 'b'], 0).catch((x) => x)
    assert.ok(e instanceof RouteError)
    assert.match(e.message, /200/)
  } finally {
    edge.close()
  }
})

test('取消导出会断开等待中的合成连接', async () => {
  const controller = new AbortController()
  const server = await fakeEdge(() => {
    controller.abort()
    return null
  })
  try {
    await assert.rejects(connectWs(server.url, {}, [], 0, controller.signal), /cancelled/)
  } finally {
    server.close()
  }
})

test('念完了却一点音频都没给，报的是 NoAudio，和连不上分得开', async () => {
  const edge = await fakeEdge(() => null, true)
  try {
    assert.ok(await connectWs(edge.url, handshakeHeaders(), ['config', 'ssml'], 0).catch((e) => e) instanceof NoAudio)
  } finally {
    edge.close()
  }
})
