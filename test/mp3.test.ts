// SPDX-License-Identifier: AGPL-3.0-or-later
// 存成 MP3：按音色拼段、每段不超过 1200 字、失败按 2/5/15 秒重试、几段接成一个文件时去掉各段开头的 ID3
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { framesOf } from '../vendor/hanxunreader/shared/tts/Audio'
import { Cancelled, joinMp3, makeMp3, MP3_CHUNK, planParts, RETRY_MS } from '../src/export/mp3'
import { noteScript } from '../src/script/markdown'
import { DEFAULTS } from '../src/settings'
import { snippetForTest } from './helpers'

/** 一帧 MPEG-2 Layer III、24 kHz、48 kbps、单声道（Edge 给的就是这种）：72000*48/24000 = 144 字节 */
function frame(fill: number): number[] {
  const f = new Array(144).fill(fill)
  f[0] = 0xff; f[1] = 0xf3; f[2] = 0x64; f[3] = 0xc4
  return f
}
const id3 = [0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 2, 9, 9]

test('同一个音色的句子拼成一段，换语言就换段，满了换段', () => {
  const parts = planParts(noteScript('第一句。第二句。An English one. Another one. 又是中文。'), DEFAULTS)
  assert.deepEqual(parts.map((p) => [p.voice.slice(0, 5), p.text]), [
    ['zh-CN', '第一句。\n第二句。'], ['en-US', 'An English one.\nAnother one.'], ['zh-CN', '又是中文。'],
  ])
  const long = planParts(noteScript('一句很长的话，'.repeat(100).replace(/，$/, '。').repeat(5)), DEFAULTS)
  assert.ok(long.length > 1 && long.every((p) => p.text.length <= MP3_CHUNK))
})

test('一长串下划线、表情只念一声，念不出的单位换成普通写法（朗读和存 MP3 一样）', () => {
  const parts = planParts(noteScript('姓名：＿＿＿＿＿＿＿＿ 日期：////////。好的😂😂😂😂😂。重5㎏。'), DEFAULTS)
  assert.deepEqual(parts.map((p) => p.text), ['姓名：＿ 日期：/。\n好的😂。\n重5kg。'])
})

test('接起来：去掉每段的 ID3，帧首尾相接', () => {
  const a = new Uint8Array([...id3, ...frame(1), ...frame(2)])
  const b = new Uint8Array([...id3, ...frame(3)])
  const out = joinMp3([a, b])
  assert.equal(out.length, 144 * 3)
  assert.deepEqual(framesOf(out).map((f) => out[f.at + 10]), [1, 2, 3])
})

test('一段失败按 2、5、15 秒重试，第四次还不行就报错；点了停就停', async () => {
  const waited: number[] = []
  let n = 0
  const ok = await makeMp3([{ text: 'x', voice: 'v' }], {
    synth: async () => { if (++n < 3) throw new Error('timeout'); return { audio: new Uint8Array(frame(7)), words: [] } },
    rate: 1, sleep: async (ms) => { waited.push(ms) },
  })
  assert.equal(ok.length, 144)
  assert.deepEqual(waited, RETRY_MS.slice(0, 2))
  await assert.rejects(makeMp3([{ text: 'x', voice: 'v' }], { synth: async () => { throw new Error('HTTP 403') }, rate: 1, sleep: async () => {} }), /HTTP 403/)
  await assert.rejects(makeMp3([{ text: 'x', voice: 'v' }], { synth: async () => ({ audio: new Uint8Array(1), words: [] }), rate: 1, cancelled: () => true }), Cancelled)
})

test('文件名里的一小截去掉不能用的字符', () => {
  assert.equal(snippetForTest('路径/不能有:冒号"引号<尖>|竖线还有很多字'), '路径 不能有 冒号 引号 尖 竖')
})

test('在最后一段等待合成时取消，成功和失败都不再写出或重试', async () => {
  for (const fail of [false, true]) {
    let stopped = false
    let waits = 0
    await assert.rejects(makeMp3([{ text: '末段', voice: 'v' }], {
      rate: 1, cancelled: () => stopped,
      synth: async () => {
        stopped = true
        if (fail) throw new Error('timeout')
        return { audio: new Uint8Array(frame(1)), words: [] }
      },
      sleep: async () => { waits++ },
    }), Cancelled)
    assert.equal(waits, 0)
  }
})

test('Edge 念不出的那段跳过、报出跳了几段；一段都念不出才算没成', async () => {
  const parts = [{ text: '好', voice: 'v' }, { text: 'ʃ', voice: 'v' }]
  let skipped = -1
  const synth = async (t: string) => ({ audio: new Uint8Array(t === '好' ? frame(5) : []), words: [] })
  const out = await makeMp3(parts, { synth, rate: 1, onSkipped: (n) => { skipped = n } })
  assert.equal(out.length, 144)
  assert.equal(skipped, 1)
  await assert.rejects(makeMp3([parts[1]], { synth, rate: 1 }), /no audio/)
})
