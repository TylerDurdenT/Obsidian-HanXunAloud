// SPDX-License-Identifier: AGPL-3.0-or-later
// 埙音：听书时点「记」那一下的回应（「声与纸」，docs/specs/visual-language.md）。眼睛多半不在屏幕上，耳朵听到这一声就知道记上了。
// 不放录音文件，用浏览器自己合成。来回调过三版（作者 2026-11-07）：
//   第一版：低音 F4 的正弦带一点高八度、一丝颤、开头一小段气声。作者觉得「还可以」，比第二版好听。
//   第二版：照真的埙调得更厚、从角滑到徵。作者觉得不如第一版。
//   第三版（这一版）：作者要「更轻灵些，不一定完全像埙」。留第一版的样子（正弦、一点高八度、一丝颤、一口气），
//   音抬到五声音阶的「角」（E5），起音更快、收得更干净，后面跟一声很淡的回响，像空屋子里余音一绕；气声更轻、更亮。
// 不到一秒，音量压得很低，不盖住朗读。
let ctx: AudioContext | null = null

const NOTE = 659.26

export function xun(): void {
  try {
    ctx ??= new AudioContext()
    const c = ctx
    void c.resume()
    const t = c.currentTime + 0.01
    const out = c.createGain()
    out.gain.setValueAtTime(0, t)
    out.gain.linearRampToValueAtTime(0.1, t + 0.025)
    out.gain.exponentialRampToValueAtTime(0.035, t + 0.22)
    out.gain.exponentialRampToValueAtTime(0.0001, t + 0.55)
    // 一声很淡的回响：延时 0.11 秒、一圈比一圈轻，让这一声有点「空」
    const echo = c.createDelay(0.5)
    echo.delayTime.value = 0.11
    const fb = c.createGain()
    fb.gain.value = 0.28
    const wet = c.createGain()
    wet.gain.value = 0.35
    out.connect(c.destination)
    out.connect(echo)
    echo.connect(fb).connect(echo)
    echo.connect(wet).connect(c.destination)
    // 主音和一点高八度，起音时从下面一丝丝托上来，带一丝颤
    for (const [freq, level] of [[NOTE, 1], [NOTE * 2, 0.08]] as const) {
      const o = c.createOscillator()
      o.type = 'sine'
      o.frequency.setValueAtTime(freq * 0.99, t)
      o.frequency.linearRampToValueAtTime(freq, t + 0.04)
      const g = c.createGain()
      g.gain.value = level
      const lfo = c.createOscillator()
      lfo.frequency.value = 5.5
      const depth = c.createGain()
      depth.gain.value = freq * 0.003
      lfo.connect(depth).connect(o.frequency)
      o.connect(g).connect(out)
      o.start(t)
      lfo.start(t)
      o.stop(t + 0.6)
      lfo.stop(t + 0.6)
    }
    // 气声：一小口，比第一版更轻、更亮
    const len = Math.floor(c.sampleRate * 0.1)
    const buf = c.createBuffer(1, len, c.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len)
    const noise = c.createBufferSource()
    noise.buffer = buf
    const band = c.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 3200
    band.Q.value = 0.9
    const ng = c.createGain()
    ng.gain.value = 0.08
    noise.connect(band).connect(ng).connect(out)
    noise.start(t)
  } catch {
    // 没有声卡、浏览器不给放：不响就不响，记照样记上
  }
}
