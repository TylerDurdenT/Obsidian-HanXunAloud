// SPDX-License-Identifier: AGPL-3.0-or-later
// 念的顺序、往前只合成两句、每句挑自己语言的音色、Edge 连不上就停下报错。<audio> 换成一个假的，「放完」由测试来按
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { noteScript } from '../src/script/markdown'
import { DEFAULTS } from '../src/settings'
import { Narrator, splitRate } from '../src/speak/narrator'

class FakeAudio {
  static last: FakeAudio
  src = ''
  ended = false
  playbackRate = 1
  preservesPitch = false
  private onEnded: (() => void) | null = null
  constructor() {
    FakeAudio.last = this
  }
  addEventListener(_: string, f: () => void) {
    this.onEnded = f
  }
  removeAttribute() {
    this.src = ''
  }
  pause() {}
  async play() {}
  finish() {
    this.ended = true
    this.onEnded?.()
  }
}
const g = globalThis as Record<string, unknown>
g['Audio'] = FakeAudio
g['window'] = globalThis
URL.createObjectURL = () => 'blob:x'
URL.revokeObjectURL = () => {}

const tick = () => new Promise((r) => setTimeout(r, 5))

test('一句句念，只往前合成两句，中英文各用各的音色，念完报 onEnd', async () => {
  const asked: string[] = []
  const tts = { synth: async (text: string, voice: string) => { asked.push(`${voice.slice(0, 5)} ${text}`); return { audio: new Uint8Array(1), words: [] } } }
  const seen: number[] = []
  let ended = false
  const n = new Narrator(tts, () => ({ ...DEFAULTS, rate: 1 }), { onLine: (i) => seen.push(i), onEnd: () => { ended = true }, onError: () => assert.fail() })
  const lines = noteScript('第一句。Second one. 第三句。第四句。第五句。')
  n.start(lines, 0)
  await tick()
  assert.deepEqual(seen, [0])
  assert.deepEqual(asked, ['zh-CN 第一句。', 'en-US Second one.', 'zh-CN 第三句。'])
  for (let i = 0; i < lines.length; i++) {
    FakeAudio.last.finish()
    await new Promise((r) => setTimeout(r, 250))
  }
  assert.deepEqual(seen, [0, 1, 2, 3, 4])
  assert.equal(asked.length, 5)
  assert.ok(ended)
})

test('一长串下划线收拾短了再送去合成', async () => {
  const asked: string[] = []
  const tts = { synth: async (text: string) => { asked.push(text); return { audio: new Uint8Array(1), words: [] } } }
  const n = new Narrator(tts, () => DEFAULTS, { onLine: () => {}, onEnd: () => {}, onError: () => assert.fail() })
  n.start(noteScript('姓名：＿＿＿＿＿＿＿＿'), 0)
  await tick()
  assert.deepEqual(asked, ['姓名：＿'])
  n.stop()
})

test('跳句：上一句、下一句、点进度条，都落在这一次读的范围里；暂停着跳也接着念', async () => {
  const tts = { synth: async () => ({ audio: new Uint8Array(1), words: [] }) }
  const seen: number[] = []
  const n = new Narrator(tts, () => DEFAULTS, { onLine: (i) => seen.push(i), onEnd: () => {}, onError: () => assert.fail() })
  n.start(noteScript('一。二。三。四。五。'), 1, 4)
  await tick()
  n.pause()
  n.jump(0)
  await tick()
  n.jump(9)
  await tick()
  assert.deepEqual(seen, [1, 1, 3])
  assert.equal(n.paused, false)
  n.stop()
})

test('Edge 连不上、系统有声音：换成系统的声音接着念，报一声；每十句试一次 Edge，通了换回来', async () => {
  const spoken: string[] = []
  const g2 = globalThis as Record<string, unknown>
  g2['SpeechSynthesisUtterance'] = class { text: string; lang = ''; rate = 1; onend: (() => void) | null = null; onerror = null; constructor(t: string) { this.text = t } }
  g2['speechSynthesis'] = {
    getVoices: () => [{}],
    speak: (u: { text: string; lang: string; onend: () => void }) => { spoken.push(`${u.lang} ${u.text}`); setTimeout(() => u.onend(), 1) },
    cancel: () => {}, pause: () => {}, resume: () => {},
  }
  let edgeUp = false
  let calls = 0
  const tts = { synth: async () => { calls++; if (!edgeUp) throw new Error('HTTP 403'); return { audio: new Uint8Array(1), words: [] } } }
  const sources: boolean[] = []
  const n = new Narrator(tts, () => ({ ...DEFAULTS, rate: 1 }), { onLine: () => {}, onEnd: () => {}, onError: () => assert.fail(), onSource: (s) => sources.push(s) })
  const lines = noteScript(Array.from({ length: 14 }, (_, i) => `第${i}句。`).join(''))
  n.start(lines, 0)
  await new Promise((r) => setTimeout(r, 20))
  assert.deepEqual(sources, [true])
  assert.equal(n.system, true)
  edgeUp = true
  for (let k = 0; k < 40 && n.system; k++) await new Promise((r) => setTimeout(r, 120))
  assert.deepEqual(sources, [true, false])
  assert.ok(spoken.length >= 10 && spoken[0].startsWith('zh-CN'))
  assert.ok(calls > 3)
  n.stop()
  delete g2['speechSynthesis']
})

test('Edge 连不上：停下，报 synth 的错', async () => {
  let err = ''
  const n = new Narrator({ synth: async () => { throw new Error('HTTP 403') } }, () => DEFAULTS, {
    onLine: () => assert.fail(), onEnd: () => {}, onError: (k, m) => { err = `${k}:${m}` },
  })
  n.start(noteScript('一句。'), 0)
  await tick()
  assert.equal(err, 'synth:HTTP 403')
  assert.equal(n.active, false)
})

test('语速两倍以内全交给 Edge，再快的交给播放器', () => {
  assert.deepEqual(splitRate(1.15), { edge: 1.15, player: 1 })
  assert.deepEqual(splitRate(3), { edge: 2, player: 1.5 })
})

test('合成尚未返回时暂停再继续，不跳过当前句', async () => {
  let release!: () => void
  const pending = new Promise<void>((resolve) => { release = resolve })
  const seen: number[] = []
  const tts = { synth: async () => { await pending; return { audio: new Uint8Array(1), words: [] } } }
  const n = new Narrator(tts, () => DEFAULTS, { onLine: (i) => seen.push(i), onEnd: () => {}, onError: () => assert.fail() })
  n.start(noteScript('第一句。第二句。'), 0)
  n.pause()
  n.resume()
  await new Promise((resolve) => setTimeout(resolve, 300))
  release()
  await tick()
  n.stop()
  assert.deepEqual(seen, [0])
})

test('自己念完了 onEnd 报 finished，按了停不报：朗读列表只在念完时接下一篇', async () => {
  const tts = { synth: async () => ({ audio: new Uint8Array(1), words: [] }) }
  const ends: boolean[] = []
  const n = new Narrator(tts, () => ({ ...DEFAULTS, rate: 1 }), { onLine: () => {}, onEnd: (f) => ends.push(f === true), onError: () => assert.fail() })
  const lines = noteScript('一。二。')
  n.start(lines, 0)
  await tick()
  n.stop()
  n.start(lines, 0)
  for (let i = 0; i < lines.length; i++) {
    await tick()
    FakeAudio.last.finish()
    await new Promise((r) => setTimeout(r, 250))
  }
  assert.deepEqual(ends, [false, true])
})

/** 像 Chromium 那样的 speechSynthesis：没在念的时候也能暂停，暂停着来的新句子排着不念，直到 resume；没在念时 resume 不算数 */
function fakeSpeech(voices: () => unknown[] = () => [{}]) {
  const spoken: string[] = []
  let paused = false
  let now: { text: string; onend: (() => void) | null } | null = null
  const start = () => {
    const u = now
    if (!u || paused) return
    spoken.push(u.text)
    setTimeout(() => {
      if (now !== u) return
      now = null
      u.onend?.()
    }, 1)
  }
  g['SpeechSynthesisUtterance'] = class { lang = ''; rate = 1; onend: (() => void) | null = null; onerror = null; constructor(public text: string) {} }
  g['speechSynthesis'] = {
    getVoices: voices,
    speak: (u: typeof now) => { now = u; start() },
    cancel: () => { now = null; paused = false },
    pause: () => { paused = true },
    resume: () => { if (now && paused) { paused = false; start() } },
  }
  return spoken
}

test('系统的声音念着、停在两句中间时暂停，接着读还能出声', async () => {
  const spoken = fakeSpeech()
  const n = new Narrator({ synth: async () => { throw new Error('offline') } }, () => ({ ...DEFAULTS, rate: 1 }), { onLine: () => {}, onEnd: () => {}, onError: () => assert.fail() })
  n.start(noteScript('第一句。第二句。第三句。'), 0)
  await new Promise((r) => setTimeout(r, 30))
  assert.deepEqual(spoken, ['第一句。'])
  n.pause() // 第一句刚念完，正在两句之间停着
  await new Promise((r) => setTimeout(r, 300))
  n.resume()
  await new Promise((r) => setTimeout(r, 300))
  assert.equal(spoken[1], '第二句。')
  n.stop()
  delete g['speechSynthesis']
})

test('系统的声音要问第二次才给得出来（Chromium 第一次总是空的）：断网时第一次朗读就能换过去', async () => {
  let asked = 0
  const spoken = fakeSpeech(() => (asked++ === 0 ? [] : [{}]))
  const n = new Narrator({ synth: async () => { throw new Error('offline') } }, () => DEFAULTS, { onLine: () => {}, onEnd: () => {}, onError: () => assert.fail('没换成系统的声音') })
  n.start(noteScript('第一句。'), 0)
  await tick()
  assert.deepEqual(spoken, ['第一句。'])
  n.stop()
  delete g['speechSynthesis']
})

test('先合成的那句碰上断网，轮到它时再试一次，不拿旧的错当真', async () => {
  let down = false
  const tts = { synth: async () => { if (down) throw new Error('offline'); return { audio: new Uint8Array(1), words: [] } } }
  const seen: number[] = []
  const n = new Narrator(tts, () => ({ ...DEFAULTS, rate: 1 }), { onLine: (i) => seen.push(i), onEnd: () => {}, onError: () => assert.fail('网早就通了') })
  down = true
  const first = tts.synth
  let calls = 0
  tts.synth = async () => { if (calls++ === 0) return { audio: new Uint8Array(1), words: [] }; return first() }
  n.start(noteScript('一句。二句。三句。'), 0)
  await tick()
  down = false
  FakeAudio.last.finish()
  await new Promise((r) => setTimeout(r, 300))
  assert.deepEqual([seen, n.system], [[0, 1], false])
  n.stop()
})

test('Edge 念不出的一句跳过去接着念，不换成系统的声音；连着三句都没声音才当成 Edge 出了问题', async () => {
  const voiced = (audio: number) => ({ audio: new Uint8Array(audio), words: [] })
  const spoken = fakeSpeech()
  const sources: boolean[] = []
  const hooks = { onLine: () => {}, onEnd: () => {}, onError: () => assert.fail(), onSource: (s: boolean) => sources.push(s) }
  const some = new Narrator({ synth: async (t: string) => voiced(t.includes('怪') ? 0 : 1) }, () => ({ ...DEFAULTS, rate: 3 }), hooks)
  some.start(noteScript('怪字。平常。'), 0)
  await new Promise((r) => setTimeout(r, 300))
  assert.deepEqual([some.cur, some.system, sources], [1, false, []])
  some.stop()
  const none = new Narrator({ synth: async () => voiced(0) }, () => ({ ...DEFAULTS, rate: 3 }), hooks)
  none.start(noteScript('一句。二句。三句。四句。'), 0)
  await new Promise((r) => setTimeout(r, 600))
  assert.deepEqual(sources, [true])
  assert.equal(spoken[0], '三句。')
  none.stop()
  delete g['speechSynthesis']
})
