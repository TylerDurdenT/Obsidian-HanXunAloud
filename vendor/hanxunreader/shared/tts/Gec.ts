// SPDX-License-Identifier: AGPL-3.0-or-later
// Edge 朗读握手要带的 Sec-MS-GEC 令牌，两种算法。都是先把当前时间换成 Windows 文件时间、向下取整到 5 分钟，
// 拼上 Edge 内置的公开令牌，再做摘要：
//   第 1 版：拼出来的字直接做 SHA-256，64 位大写十六进制。
//   第 2 版：前面再垫一句微软的版权声明（57 个字节）做 SHA-256；再用摘要的前 8 个字节当钥匙，对同一串字节算一个
//           64 位的校验和（微软叫它 CS64），写成「16 位十六进制-64 位十六进制」。2026-10-13 社区从 Edge 155 里
//           算出来的。校验和这一段是照项目里写好的一份算法说明（docs/notes/edge-tts-protocol.md 的「第 2 版校验和的
//           算法说明」）自己写的，没有参照任何现成的实现，最后用社区公布的样例核对结果。
// 这个文件不碰任何鸿蒙的接口，SHA-256 由调用的一方算好传进来，所以云端能直接拿它跑测试
// （contracts/test/harmony-gec.test.ts）。

/** Edge 内置的公开令牌，各家客户端都写死在代码里 */
export const TRUSTED_TOKEN: string = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';

/** 1601-01-01 到 1970-01-01 的秒数（Windows 文件时间的起点） */
const WIN_EPOCH: number = 11644473600;

/**
 * 当前时间（Unix 秒）换成 Windows 文件时间（100 纳秒为单位），向下取整到 5 分钟，写成十进制。
 * 取整后的数是 3,000,000,000 的整数倍，写成「n*3」后面跟九个零，不经过超过 2^53 的整数运算。
 */
export function ticksOf(unixSec: number): string {
  return `${Math.floor((Math.floor(unixSec) + WIN_EPOCH) / 300) * 3}000000000`;
}

/** 第 1 版要做 SHA-256 的那串字节 */
export function v1Input(unixSec: number): Uint8Array {
  return ascii(ticksOf(unixSec) + TRUSTED_TOKEN);
}

const PREFIX: string = 'Copyright (C) Microsoft Corporation. All rights reserved.';

/** 第 2 版要做 SHA-256、也要算校验和的那串字节：版权声明 + 时间 + 令牌 */
export function v2Input(unixSec: number): Uint8Array {
  return ascii(PREFIX + ticksOf(unixSec) + TRUSTED_TOKEN);
}

/** 第 1 版的令牌：SHA-256 的大写十六进制 */
export function v1Token(digest: Uint8Array): string {
  return hex(digest);
}

/** 第 2 版的令牌：data 是 v2Input 的结果，digest 是它的 SHA-256，写成「校验和-摘要」，都是大写十六进制 */
export function v2Token(data: Uint8Array, digest: Uint8Array): string {
  const words: number[] = toWords(data);
  const a: number = (readLe32(digest, 0) | 1) >>> 0;
  const b: number = (readLe32(digest, 4) | 1) >>> 0;
  const first: number[] = chainOne(words, a, b);
  const second: number[] = chainTwo(words, a, b);
  const out = new Uint8Array(8);
  writeLe32(out, 0, (first[0] ^ second[0]) >>> 0);
  writeLe32(out, 4, (first[1] ^ second[1]) >>> 0);
  return `${hex(out)}-${hex(digest)}`;
}

/** 低 32 位的乘积，按无符号数 */
function times(x: number, y: number): number {
  return Math.imul(x, y) >>> 0;
}

/** 低 32 位的和，按无符号数 */
function plus(x: number, y: number): number {
  return (x + y) >>> 0;
}

/** 32 位整数循环左移 16 位，也就是高低两半对调 */
function swapHalves(x: number): number {
  return ((x << 16) | (x >>> 16)) >>> 0;
}

function readLe32(bytes: Uint8Array, at: number): number {
  return (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0;
}

function writeLe32(bytes: Uint8Array, at: number, v: number): void {
  bytes[at] = v & 0xff;
  bytes[at + 1] = (v >>> 8) & 0xff;
  bytes[at + 2] = (v >>> 16) & 0xff;
  bytes[at + 3] = (v >>> 24) & 0xff;
}

/** 补零到 8 的倍数，再按小端读成 32 位的字，个数一定是偶数 */
function toWords(data: Uint8Array): number[] {
  const padded = new Uint8Array(Math.ceil(data.length / 8) * 8);
  padded.set(data);
  const words: number[] = [];
  for (let at = 0; at < padded.length; at += 4) {
    words.push(readLe32(padded, at));
  }
  return words;
}

/** 第一条链，结果是 [最后一组的 lastA, 全部的 sumA] */
function chainOne(words: number[], a: number, b: number): number[] {
  let sum: number = 0;
  let last: number = 0;
  for (let i = 0; i < words.length; i += 2) {
    const x: number = words[i];
    const y: number = words[i + 1];
    let t: number = swapHalves(plus(times(swapHalves(x), 0xEF0569FB), times(x, a)));
    let q: number = times(t, 0x76F50F34);
    sum = plus(sum, plus(times(swapHalves(q), 0xC3EFEA97), q));
    t = swapHalves(plus(times(swapHalves(y), 0xC31713DB), times(y, b)));
    q = times(t, 0x1881CE3C);
    last = plus(times(swapHalves(q), 0x35BD1EC9), q);
    sum = plus(sum, last);
  }
  return [last, sum];
}

/** 第二条链里状态要依次乘的四个数 */
const MIXERS: number[] = [0xCF98B111, 0x87085B9F, 0x12CEB96D, 0x257E1D83];

/** 第二条链，结果是 [最后的 state, 全部的 sumB] */
function chainTwo(words: number[], a: number, b: number): number[] {
  let state: number = 0;
  let sum: number = 0;
  for (let i = 0; i < words.length; i += 2) {
    const x: number = words[i];
    const y: number = words[i + 1];
    state = times(plus(state, x), a);
    for (let k = 0; k < MIXERS.length; k++) {
      state = times(swapHalves(state), MIXERS[k]);
    }
    let t: number = times(plus(y, state), b);
    t = times(swapHalves(t), 0xA27416F5);
    t = swapHalves(times(swapHalves(t), 0xD38396FF));
    sum = plus(sum, state);
    state = times(swapHalves(times(t, 0x7C932B89)), 0xBFA49F69);
    sum = plus(sum, state);
  }
  return [state, sum];
}

export function hex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
  }
  return out.toUpperCase();
}

function ascii(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    out[i] = s.charCodeAt(i) & 0xff;
  }
  return out;
}

