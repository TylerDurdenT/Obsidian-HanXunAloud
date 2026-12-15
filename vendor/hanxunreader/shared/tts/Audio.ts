// SPDX-License-Identifier: AGPL-3.0-or-later
// 把 Edge 每句音频前后自带的静音裁掉。Edge 每句前面约 0.18 秒、后面约 0.8 秒是静音（Readest 量过，
// readest#5414），一句接一句放就是每句之间停一秒。Readest 在网页里把整段解码成波形再按音量裁；
// 鸿蒙的 ArkTS 里没有现成的 MP3 解码，这里换一个不用解码的办法：合成时让 Edge 顺便报每个字从第几毫秒
// 念到第几毫秒（WordBoundary），按第一个字和最后一个字的时间，整帧整帧地把前后的静音帧删掉。
// Edge 给的是 24 kHz 单声道 48 kbps 的 MP3，一帧 576 个采样、24 毫秒，删几帧不用重新编码。
// 这个文件不碰鸿蒙的接口，云端拿它跑测试（contracts/test/harmony-audio.test.ts）。

/** 第一个字前面留多少毫秒。往前删的帧可能存着后面一两帧要用的数据（MP3 的比特池），留够了缺的只是静音 */
const LEAD_MS: number = 60;
/** 最后一个字后面留多少毫秒。Edge 报的字的时长到声母韵母念完为止，尾音还要拖一点；解码器还有约一帧的延迟 */
const TAIL_MS: number = 200;

/** 一帧在文件里的位置和它在时间上的起止（毫秒） */
export interface Frame {
  at: number;
  size: number;
  startMs: number;
  endMs: number;
}

/** 念出声的那一段，从第一个字开始到最后一个字念完（毫秒，从音频开头算） */
export interface Span {
  startMs: number;
  endMs: number;
}

const BITRATE_V1: number[] = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATE_V2: number[] = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATE_V1: number[] = [44100, 48000, 32000];
const RATE_V2: number[] = [22050, 24000, 16000];
const RATE_V25: number[] = [11025, 12000, 8000];

/** 跳过开头的 ID3 标签（Edge 不带，别处来的 MP3 可能带） */
function audioStart(b: Uint8Array): number {
  if (b.length >= 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) {
    const size = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
    const footer = (b[5] & 0x10) !== 0 ? 10 : 0;
    return 10 + size + footer;
  }
  return 0;
}

/** 从第 at 个字节开始的一帧有多长；不是 MPEG Layer III 的帧头返回 0 */
function frameAt(b: Uint8Array, at: number): number {
  if (at + 4 > b.length || b[at] !== 0xff || (b[at + 1] & 0xe0) !== 0xe0) {
    return 0;
  }
  const version = (b[at + 1] >> 3) & 3;
  const layer = (b[at + 1] >> 1) & 3;
  const bitrateIdx = b[at + 2] >> 4;
  const rateIdx = (b[at + 2] >> 2) & 3;
  const pad = (b[at + 2] >> 1) & 1;
  if (version === 1 || layer !== 1 || bitrateIdx === 0 || bitrateIdx === 15 || rateIdx === 3) {
    return 0;
  }
  const v1 = version === 3;
  const kbps = v1 ? BITRATE_V1[bitrateIdx] : BITRATE_V2[bitrateIdx];
  const rate = v1 ? RATE_V1[rateIdx] : version === 2 ? RATE_V2[rateIdx] : RATE_V25[rateIdx];
  return Math.floor((v1 ? 144000 : 72000) * kbps / rate) + pad;
}

function samplesOf(b: Uint8Array, at: number): number {
  return ((b[at + 1] >> 3) & 3) === 3 ? 1152 : 576;
}

function rateOf(b: Uint8Array, at: number): number {
  const version = (b[at + 1] >> 3) & 3;
  const idx = (b[at + 2] >> 2) & 3;
  return version === 3 ? RATE_V1[idx] : version === 2 ? RATE_V2[idx] : RATE_V25[idx];
}

/** 一帧里有没有 Xing、Info、VBRI 的头（编码器记总帧数用的，本身是一帧静音） */
function isInfoFrame(b: Uint8Array, f: Frame): boolean {
  const end = Math.min(b.length, f.at + f.size) - 4;
  for (let i = f.at + 4; i <= end; i++) {
    const a = b[i];
    if ((a === 0x58 && b[i + 1] === 0x69 && b[i + 2] === 0x6e && b[i + 3] === 0x67) ||
      (a === 0x49 && b[i + 1] === 0x6e && b[i + 2] === 0x66 && b[i + 3] === 0x6f) ||
      (a === 0x56 && b[i + 1] === 0x42 && b[i + 2] === 0x52 && b[i + 3] === 0x49)) {
      return true;
    }
  }
  return false;
}

/** MP3 里的一帧帧。碰到认不出的字节就停，后面的不算（坏了最多少几帧，不出错） */
export function framesOf(b: Uint8Array): Frame[] {
  const out: Frame[] = [];
  let at = audioStart(b);
  let ms = 0;
  while (at < b.length) {
    const size = frameAt(b, at);
    if (size <= 4 || at + size > b.length) {
      break;
    }
    const len = samplesOf(b, at) * 1000 / rateOf(b, at);
    const f: Frame = { at: at, size: size, startMs: ms, endMs: ms + len };
    out.push(f);
    ms += len;
    at += size;
  }
  return out;
}

/** 合成时 Edge 发来的 audio.metadata 消息（整条文本，头和 JSON 之间隔一个空行），读出每个字（词）从第几毫秒念到第几毫秒，按先后排好 */
export function wordsOf(messages: string[]): Span[] {
  const out: Span[] = [];
  for (const m of messages) {
    const cut = m.indexOf('\r\n\r\n');
    let body: Record<string, Object> | null = null;
    try {
      body = JSON.parse(cut >= 0 ? m.slice(cut + 4) : m) as Record<string, Object>;
    } catch (e) {
      continue;
    }
    const list = body !== null && typeof body === 'object' ? body['Metadata'] : undefined;
    if (!Array.isArray(list)) {
      continue;
    }
    for (const item of list as Object[]) {
      const rec = item as Record<string, Object>;
      if (rec === null || typeof rec !== 'object' || rec['Type'] !== 'WordBoundary') {
        continue;
      }
      const data = rec['Data'] as Record<string, Object>;
      if (data === null || typeof data !== 'object') {
        continue;
      }
      const offset = data['Offset'];
      const duration = data['Duration'];
      if (typeof offset !== 'number' || typeof duration !== 'number' || !isFinite(offset) || !isFinite(duration) ||
        offset < 0 || duration < 0) {
        continue;
      }
      // 时间的单位是 100 纳秒
      const s = (offset as number) / 10000;
      const w: Span = { startMs: s, endMs: s + (duration as number) / 10000 };
      out.push(w);
    }
  }
  out.sort((a: Span, b: Span): number => a.startMs - b.startMs);
  return out;
}

/** 第一个字和最后一个字的时间，裁前后的静音用 */
export function spanOf(messages: string[]): Span | null {
  const words = wordsOf(messages);
  if (words.length === 0) {
    return null;
  }
  let end = -1;
  for (const w of words) {
    end = Math.max(end, w.endMs);
  }
  const start = words[0].startMs;
  if (end <= start) {
    return null;
  }
  const span: Span = { startMs: start, endMs: end };
  return span;
}

/** 墨线的一格多少毫秒，和 Windows 那边 Rust 算的音量包络一样（contracts/src/level.ts 的 LEVEL_STEP） */
const LEVEL_STEP_MS: number = 50;
/** Edge 的一帧多长；裁过的音频从第一个字前 LEAD_MS 那帧的开头算起 */
const FRAME_MS: number = 24;
/** 一句最多算多少格（100 秒），怪长的句子不至于开一个大数组 */
const LEVEL_MAX: number = 2000;

/**
 * 鸿蒙上拿不到解码后的声音，墨线跟着的「音量」用 Edge 报的每个字的时间凑：念着字的那几格高、字和字之间的空当低，
 * 一个字里先起后落（起得快、落到一半），交给网页核心再快起慢落地抹平（contracts/src/level.ts）。
 * 时间从裁过静音的那段音频的开头算；speed 是播放器的倍速（快过两倍时 1.5），一格是播放时的 50 毫秒。
 * 返回 0～100 的一串，和 Windows 的 tts_enqueue 返回的一样
 */
export function levelOf(words: Span[], speed: number): number[] {
  if (words.length === 0 || !(speed > 0) || !isFinite(speed)) {
    return [];
  }
  const t0 = Math.max(0, Math.floor((words[0].startMs - LEAD_MS) / FRAME_MS) * FRAME_MS);
  let end = 0;
  for (const w of words) {
    end = Math.max(end, w.endMs);
  }
  const n = Math.min(LEVEL_MAX, Math.ceil((end - t0) / speed / LEVEL_STEP_MS) + 1);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    out.push(0);
  }
  for (const w of words) {
    const dur = Math.max(1, w.endMs - w.startMs);
    const from = Math.max(0, Math.floor((w.startMs - t0) / speed / LEVEL_STEP_MS));
    const to = Math.min(n - 1, Math.ceil((w.endMs - t0) / speed / LEVEL_STEP_MS));
    for (let i = from; i <= to; i++) {
      const x = Math.min(1, Math.max(0, (t0 + i * LEVEL_STEP_MS * speed - w.startMs) / dur));
      const v = x < 0.25 ? 0.6 + 1.6 * x : 1 - 0.5 * (x - 0.25) / 0.75;
      out[i] = Math.max(out[i], Math.round(v * 100));
    }
  }
  return out;
}

/** 按念出声的那一段删掉前后的静音帧。认不出帧、没有时间、裁完太短的，原样返回 */
export function trimSilence(b: Uint8Array, span: Span | null): Uint8Array {
  if (span === null) {
    return b;
  }
  const frames = framesOf(b);
  if (frames.length === 0) {
    return b;
  }
  const from = span.startMs - LEAD_MS;
  const to = span.endMs + TAIL_MS;
  const keep: Frame[] = frames.filter((f: Frame, i: number): boolean =>
    f.endMs > from && f.startMs < to && !(i === 0 && isInfoFrame(b, f)));
  if (keep.length === 0) {
    return b;
  }
  let total = 0;
  for (const f of keep) {
    total += f.size;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const f of keep) {
    out.set(b.subarray(f.at, f.at + f.size), at);
    at += f.size;
  }
  return out;
}
