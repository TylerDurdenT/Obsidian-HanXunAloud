// SPDX-License-Identifier: AGPL-3.0-or-later
// 送去合成之前，把念出来没完没了的、会被悄悄跳过的收拾一下。只改送去合成的字，屏幕上的字、每句的位置都不动。
// Edge 会把每个符号都念出名字：二十个下划线念十五秒，一条长网址念十六秒（2026-12-23 对着真的 Edge 量的，
// 哪些符号出声、各念多久在 docs/notes/tts-long-runs.md）。鸿蒙、Windows、安卓和汉埙朗读插件用同一份，
// 秦简OCR 照着写了一份 Rust 的，三边共用一套例子 contracts/samples/tts/sayable.json。
// 一个字一个字地看，不用正则的回看、不用表情的 Unicode 类别：鸿蒙的正则引擎不一定认。

/** 同一个符号连着出现这么多次就只念一声；两个的（C++、**、==、//）照念 */
const SYMBOL_RUN: number = 3;
/** 隔着别的符号的几格填空（__ / __ / ____）照着念，多过这么多格的是花边 */
const FORM_MAX: number = 8;
/** 一处最多念几个不一样的表情 */
const EMOJI_MAX: number = 3;
/** 同一个字连着最多念几个（哈哈哈……） */
const LETTER_MAX: number = 8;
/** 哈希、编码念开头几个 */
const CODE_HEAD: number = 6;

/** 念得出名字的符号（数学符号、表情按码位范围认，见 spokenSymbol） */
const SPOKEN: string = '_*=#+/\\%&@$^:＿＊＝＃＋／＼％＆＠＄＾：©®™°±×÷£€¥￥‰℃℉¤';
/** 不出声、但常和上面那些排在一起当花边的 */
const QUIET: string = ' \t\u00a0\u3000-–—~～.·•|<>`';

/** 看不见的字符：夹在词中间，Edge 会把一个词当两个念 */
const HIDDEN: RegExp = /[\u200b\u2060\ufeff]/g;
/** 有没有要换成普通写法的字，没有就不一个个看了（代理对的前半 \ud835 是花体字母那一片） */
const ODD: RegExp = /[\ud835№\u2776-\u277f\u24b6-\u24e9\u3251-\u325f\u32b1-\u32bf\u3380-\u33df]/;
/** Edge 遇到就跳过去的单位：5㎏ 只念「五」。念得出来的（㎡、㎥、℃）不在这里 */
const UNITS: string = '㎎mg ㎏kg ㎖ml ㎗dl ㎘kl ㎜mm ㎝cm ㎞km ㎐Hz ㎑kHz ㎒MHz ㎓GHz ㎾kW ㏄cc';

const URL: RegExp = /(?:https?:\/\/|ftp:\/\/|www\.)([a-z0-9][a-z0-9.-]*[a-z0-9])(?::\d+)?([/?#][!#-;=?-Z[\]_a-z~]*)?/gi;
const UUID: RegExp = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const CODE: RegExp = /[A-Za-z0-9+/]{24,}={0,2}/g;

function has(set: string, cp: number): boolean {
  return cp <= 0xffff && set.indexOf(String.fromCharCode(cp)) >= 0;
}

function isEmoji(cp: number): boolean {
  return (cp >= 0x1f000 && cp <= 0x1faff) || (cp >= 0x2600 && cp <= 0x27bf) || (cp >= 0x2300 && cp <= 0x23ff) ||
    cp === 0x2b50 || cp === 0x2b55;
}

function isFlag(cp: number): boolean {
  return cp >= 0x1f1e6 && cp <= 0x1f1ff;
}

function spokenSymbol(cp: number): boolean {
  return has(SPOKEN, cp) || (cp >= 0x2200 && cp <= 0x22ff) || isEmoji(cp);
}

function isAsciiWord(c: string): boolean {
  return /^[A-Za-z0-9]$/.test(c);
}

function isBlank(c: string): boolean {
  return c === '_' || c === '＿';
}

/** 从 i 起这个表情有多长：变体记号、肤色、用零宽连字拼起来的一家人、两个字母拼的国旗都算一个 */
function emojiEnd(text: string, i: number): number {
  const first = text.codePointAt(i) as number;
  let j = i + (first > 0xffff ? 2 : 1);
  if (isFlag(first)) {
    const next = text.codePointAt(j);
    return next !== undefined && isFlag(next) ? j + 2 : j;
  }
  while (j < text.length) {
    const cp = text.codePointAt(j) as number;
    if (cp === 0xfe0f || cp === 0xfe0e || cp === 0x20e3) {
      j += 1;
    } else if ((cp >= 0x1f3fb && cp <= 0x1f3ff) || (cp >= 0xe0020 && cp <= 0xe007f)) {
      j += 2;
    } else if (cp === 0x200d && j + 1 < text.length && isEmoji(text.codePointAt(j + 1) as number)) {
      j += 1 + ((text.codePointAt(j + 1) as number) > 0xffff ? 2 : 1);
    } else {
      break;
    }
  }
  return j;
}

/** 换成普通写法：Edge 念不出、会整个跳过去的花体字母、圈里的字母、单位、编号 */
function plainLetters(text: string): string {
  if (!ODD.test(text)) {
    return text;
  }
  let out = '';
  let i = 0;
  while (i < text.length) {
    const cp = text.codePointAt(i) as number;
    const n = cp > 0xffff ? 2 : 1;
    const ch = text.substring(i, i + n);
    i += n;
    if (cp >= 0x1d400 && cp <= 0x1d6a3) {
      // 大写二十六个、小写二十六个，十三种字体挨着排
      const k = (cp - 0x1d400) % 52;
      out += String.fromCharCode(k < 26 ? 65 + k : 97 + k - 26);
    } else if (cp >= 0x1d7ce && cp <= 0x1d7ff) {
      out += String.fromCharCode(48 + (cp - 0x1d7ce) % 10);
    } else if (cp >= 0x24b6 && cp <= 0x24cf) {
      out += String.fromCharCode(65 + cp - 0x24b6);
    } else if (cp >= 0x24d0 && cp <= 0x24e9) {
      out += String.fromCharCode(97 + cp - 0x24d0);
    } else if (cp >= 0x2776 && cp <= 0x277f) {
      // 实心圈的一到十换成空心圈的，中文音色念得出
      out += String.fromCharCode(0x2460 + cp - 0x2776);
    } else if (cp >= 0x3251 && cp <= 0x325f) {
      out += `${21 + cp - 0x3251}`;
    } else if (cp >= 0x32b1 && cp <= 0x32bf) {
      out += `${36 + cp - 0x32b1}`;
    } else if (ch === '№') {
      out += 'No.';
    } else {
      const at = cp >= 0x3380 && cp <= 0x33df ? UNITS.indexOf(ch) : -1;
      out += at < 0 ? ch : UNITS.substring(at + 1).split(' ')[0];
    }
  }
  return out;
}

/** 长网址只念网站的名字；后面跟着的标点是这句话的，还回去 */
function shortUrls(text: string): string {
  if (text.indexOf('://') < 0 && text.indexOf('www.') < 0) {
    return text;
  }
  return text.replace(URL, (whole: string, host: string, path: string | undefined): string => {
    const rest: string = path === undefined ? '' : path;
    if (rest === '' && whole.indexOf('://') < 0) {
      return whole;
    }
    const tail = /[.,;:!?)\]']*$/.exec(rest);
    return host.replace(/^www\./i, '') + (tail === null ? '' : tail[0]);
  });
}

/** 哈希、base64：字母和数字来回换好几次的一长串，念开头几个 */
function shortCodes(text: string): string {
  return text.replace(UUID, (id: string): string => `${id.substring(0, CODE_HEAD)}…`).replace(CODE, (code: string): string => {
    let turns = 0;
    let before = false;
    for (let i = 0; i < code.length; i++) {
      const c = code.charCodeAt(i);
      const digit = c >= 48 && c <= 57;
      if (i > 0 && digit !== before) {
        turns++;
      }
      before = digit;
    }
    return turns >= 4 ? `${code.substring(0, CODE_HEAD)}…` : code;
  });
}

/** 从 from 起连着的一片符号（中间可以夹不出声的），能并就并。返回念哪些、到哪里为止 */
class Stretch {
  said: string = '';
  end: number = 0;

  constructor(text: string, from: number) {
    const parts: string[] = [];
    let spoken = 0;
    let i = from;
    while (i < text.length) {
      const cp = text.codePointAt(i) as number;
      const loud = spokenSymbol(cp);
      if (!loud && !has(QUIET, cp)) {
        break;
      }
      const e = isEmoji(cp) ? emojiEnd(text, i) : i + 1;
      parts.push(text.substring(i, e));
      i = e;
      if (loud) {
        // 到最后一个出声的为止，后面的空格、句点不算
        spoken = parts.length;
        this.end = e;
      }
    }
    const count: Map<string, number> = new Map<string, number>();
    // 几处填空：下划线之间隔着别的符号才算另一处，只隔着空格的是同一处
    let blanks = 0;
    let before = '';
    for (let k = 0; k < spoken; k++) {
      const p = parts[k];
      count.set(p, (count.get(p) ?? 0) + 1);
      if (p.trim() !== '') {
        blanks += isBlank(p) && !isBlank(before) ? 1 : 0;
        before = p;
      }
    }
    // 下划线两条就是填空，也只念一声；挨着英文字母的是代码里的名字（__init__），照念
    const inName = spoken > 0 && ((from > 0 && isBlank(parts[0]) && isAsciiWord(text.charAt(from - 1))) ||
      (this.end < text.length && isBlank(parts[spoken - 1]) && isAsciiWord(text.charAt(this.end))));
    // 日期 __ / __ / ____、算式 ____ + ____ = ____：每格都念，中间的符号也念，只并挨着的
    const form = !inName && blanks > 1 && blanks <= FORM_MAX;
    before = '';
    const seen: Set<string> = new Set<string>();
    let faces = 0;
    // 不出声的跟着后面那个走：后面的并掉了，它也不要
    let quiet = '';
    for (let k = 0; k < spoken; k++) {
      const p = parts[k];
      const cp = p.codePointAt(0) as number;
      const again = form ? p === before : seen.has(p);
      seen.add(p);
      if (p.trim() !== '') {
        before = p;
      }
      if (!spokenSymbol(cp)) {
        quiet += p;
        continue;
      }
      let dropped = false;
      if (isEmoji(cp)) {
        dropped = again || faces >= EMOJI_MAX;
        faces += dropped ? 0 : 1;
      } else {
        const always = form || (isBlank(p) && !inName);
        dropped = again && (always || (count.get(p) as number) >= SYMBOL_RUN);
      }
      if (!dropped) {
        this.said += quiet + p;
      }
      quiet = '';
    }
  }
}

/** 一长串符号、表情只念一声，同一个字连着很多个的念几个 */
function shortRuns(text: string): string {
  let out = '';
  let kept = 0;
  let i = 0;
  let last = -1;
  let same = 0;
  while (i < text.length) {
    const cp = text.codePointAt(i) as number;
    const n = cp > 0xffff ? 2 : 1;
    if (spokenSymbol(cp)) {
      const s = new Stretch(text, i);
      if (s.said.length !== s.end - i) {
        out += text.substring(kept, i) + s.said;
        kept = s.end;
      }
      i = s.end;
      last = -1;
      continue;
    }
    same = cp === last ? same + 1 : 1;
    last = cp;
    // 标点管停顿、数字一个都不能少，只收字
    if (same > LETTER_MAX && /^\p{L}$/u.test(text.substring(i, i + n))) {
      out += text.substring(kept, i);
      kept = i + n;
    }
    i += n;
  }
  return kept === 0 ? text : out + text.substring(kept);
}

/** 送去合成的字。哪家的音色都一样，系统自带的声音也用它 */
export function sayable(text: string): string {
  const said = shortRuns(shortCodes(shortUrls(plainLetters(text.replace(HIDDEN, '')))));
  return said.trim() === '' ? text : said;
}
