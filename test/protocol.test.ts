// SPDX-License-Identifier: AGPL-3.0-or-later
// Edge 朗读里不联网的那一半。令牌的样例、换连法的规矩照汉埙Reader 的 tauri/host/src/edge.rs 的测试
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { audioOf, gecToken, NoAudio, parseHttpDate, ROUTES, RouteError, ssmlMessage, tryRoutes, webSha256, wsUrl } from '../src/edge/protocol'
import { EdgeTts } from '../src/edge/edge'
import type { Connect } from '../src/edge/socket'

test('第 2 版令牌和社区公布的样例一样，5 分钟里不变', async () => {
  const v2 = (t: number) => gecToken(2, t, webSha256)
  assert.equal(await v2(1_791_888_000), '492D7694A183A45E-56E821F95D4579C5B7C7E33DC7303FF379EC36D510213555BBBB9EB17EF15876')
  assert.equal(await v2(1_791_888_299), await v2(1_791_888_000))
  assert.equal(await v2(1_791_888_300), '6D26B5F5B70269AD-280E82E1BBE24E4E8866E3502EB6277B9436F61ABDC1C224518A038BBD7BBDAD')
  assert.equal(await v2(1_700_000_000), '2CD23A2CA0B2595A-F3C846C370E05F9CC83ACC5F995C5F5D87A4D0F14CE8936A0F902E64099E38A2')
  const v1 = await gecToken(1, 1_791_888_000, webSha256)
  assert.match(v1, /^[0-9A-F]{64}$/)
  assert.notEqual(await gecToken(1, 1_791_888_300, webSha256), v1)
})

test('三种连法的地址', async () => {
  const u = await wsUrl(ROUTES[0], 1_791_888_000, 'CID', webSha256)
  assert.ok(u.startsWith('wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1?Ocp-Apim-Subscription-Key='))
  assert.ok(u.endsWith('&Sec-MS-GEC-Version=2-143.0.3650.75'))
  assert.ok((await wsUrl(ROUTES[1], 0, 'CID', webSha256)).startsWith('wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken='))
  assert.ok((await wsUrl(ROUTES[2], 0, 'CID', webSha256)).endsWith('&Sec-MS-GEC-Version=1-143.0.3650.75'))
})

test('SSML：xml:lang 取音色名的前两节，三个字母的语言代码不切坏；特殊字符转义', () => {
  assert.match(ssmlMessage('R', 'a', 'fil-PH-BlessicaNeural', 1), /xml:lang="fil-PH"/)
  assert.match(ssmlMessage('R', 'a', 'zh-CN-liaoning-XiaobeiNeural', 1.15), /xml:lang="zh-CN".*rate="\+15%"/)
  assert.match(ssmlMessage('R', '<a&b>', 'en-US-AnaNeural', 0.8), /&lt;a&amp;b&gt;<\/prosody>.*$/)
  assert.match(ssmlMessage('R', 'x', 'en-US-AnaNeural', 0.8), /rate="-20%"/)
})

test('二进制帧：头里写着 Path:audio 的才是音频', () => {
  const head = new TextEncoder().encode('X-RequestId:1\r\nPath:audio\r\n')
  const frame = new Uint8Array([0, head.length, ...head, 9, 8, 7])
  assert.deepEqual(Array.from(audioOf(frame)!), [9, 8, 7])
  assert.equal(audioOf(new Uint8Array([0, 50, 1])), null)
  assert.equal(audioOf(new Uint8Array([1])), null)
})

test('响应头的 Date', () => {
  assert.equal(parseHttpDate('Tue, 13 Oct 2026 10:40:00 GMT'), 1_791_888_000)
  assert.equal(parseHttpDate('乱写'), null)
})

test('什么错都换下一种（2026-10-28 新地址回 HTTP 200 那次），从上次连上的那种试起', async () => {
  const tried: number[] = []
  const got = await tryRoutes(0, 0, async (i) => {
    tried.push(i)
    if (i < 2) throw new RouteError('HTTP 200')
    return '音频'
  })
  assert.deepEqual([got.route, got.value, tried], [2, '音频', [0, 1, 2]])
  const again: number[] = []
  const got2 = await tryRoutes(2, 0, async (i) => {
    again.push(i)
    if (i !== 1) throw new Error('连不上')
    return i
  })
  assert.deepEqual([got2.route, again], [1, [2, 0, 1]])
  await assert.rejects(tryRoutes(0, 0, async () => { throw new RouteError('HTTP 403') }), /HTTP 403/)
})

test('时钟不准：按服务器时间校正一次再试同一种', async () => {
  const tried: Array<[number, number]> = []
  const got = await tryRoutes(0, 0, async (i, skew) => {
    tried.push([i, skew])
    if (skew === 0) throw new RouteError('HTTP 403', 400)
    return 'ok'
  })
  assert.deepEqual(tried, [[0, 0], [0, 400]])
  assert.equal(got.skew, 400)
})

test('EdgeTts 连上了别的连法就记下来，下一句从它试起；都不通转两圈再报错', async () => {
  const seen: string[] = []
  const connect: Connect = async (url) => {
    seen.push(url.slice(6, 30))
    if (!url.includes('bing.com')) throw new RouteError('HTTP 200')
    return { audio: new Uint8Array([1, 2, 3]), metas: [] }
  }
  const saved: number[] = []
  const edge = new EdgeTts({ connect, route: 0, onRoute: (r) => saved.push(r), pauseMs: 0, now: () => 1_791_888_000 })
  assert.deepEqual(Array.from((await edge.synth('你好', 'zh-CN-XiaoxiaoNeural', 1)).audio), [1, 2, 3])
  assert.deepEqual(saved, [1])
  seen.length = 0
  await edge.synth('再一句', 'zh-CN-XiaoxiaoNeural', 1)
  assert.equal(seen.length, 1)

  let calls = 0
  const dead = new EdgeTts({ connect: async () => { calls++; throw new RouteError('timeout') }, route: 0, pauseMs: 0 })
  await assert.rejects(dead.synth('x', 'zh-CN-XiaoxiaoNeural', 1), /timeout/)
  assert.equal(calls, 6)
})

test('probe 三种挨个试、各报各的', async () => {
  const edge = new EdgeTts({
    connect: async (url) => {
      if (url.includes('Version=1-')) throw new RouteError('HTTP 403')
      return { audio: new Uint8Array(10), metas: [] }
    },
    route: 0,
  })
  const r = await edge.probe('试', 'zh-CN-XiaoxiaoNeural')
  assert.deepEqual(r.map((x) => [x.route, x.ok, x.error]), [[0, true, ''], [1, true, ''], [2, false, 'HTTP 403']])
})

test('校正过时钟以后电脑自己把时间对准了，下一句还能连上', async () => {
  // 偏差是「服务器减本机」，以前算成了「服务器减校正过的时间」：对准以后两头来回跳，一直 403，重开 Obsidian 才好
  let local = 1_791_888_000 - 600
  const connect: Connect = async (_url, _headers, _messages, nowSec) => {
    const off = 1_791_888_000 - nowSec
    if (Math.abs(off) >= 60) throw new RouteError('HTTP 403', off)
    return { audio: new Uint8Array([1]), metas: [] }
  }
  const edge = new EdgeTts({ connect, route: 0, pauseMs: 0, now: () => local })
  await edge.synth('一', 'zh-CN-XiaoxiaoNeural', 1)
  assert.equal(edge.skew, 600)
  local = 1_791_888_000
  await edge.synth('二', 'zh-CN-XiaoxiaoNeural', 1)
  assert.equal(edge.skew, 0)
  local = 1_791_888_000 - 300
  assert.ok((await edge.probe('三', 'zh-CN-XiaoxiaoNeural')).every((r) => r.ok))
})

test('Edge 连上了、念完了，就是没有声音（它念不出的字）：给空的音频，不当成连不上，也不再转第二圈', async () => {
  let calls = 0
  const edge = new EdgeTts({ connect: async () => { calls++; throw new NoAudio() }, route: 0, pauseMs: 0 })
  assert.equal((await edge.synth('հայերեն', 'en-US-AnaNeural', 1)).audio.length, 0)
  assert.equal(calls, 3)
})
