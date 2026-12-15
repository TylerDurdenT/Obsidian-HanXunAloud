// SPDX-License-Identifier: AGPL-3.0-or-later
// 按每句的语言挑 Edge 的音色。朗读稿里每句带着 lang（zh、en……），认不出语言的句子没有 lang，按中文念：
// 这一版的用户读的多是中文书，书里夹的英文单词也是中文音色念得顺。
// 默认值和每种语言能选的音色照秦简OCR 的设置页（crates/qj-app/src/settings.rs、qj-core/src/config.rs，2026-10-20），
// 默认值也就是作者在秦简OCR 里定的偏好：中文晓晓、英文 Ana（秦简OCR 0.3 起从 Emma 换成 Ana）、法文 Eloise……；
// 西班牙文例外，作者 2026-10-21 要默认 Ximena（秦简OCR 是 Dalia）。
// 表里没有的音色用户能自己加（custom，语言代码 → 音色名），照秦简OCR「其他音色自己写」的路子；只加在这八种语言下。
// 八种以外朗读稿还认得出五十一种（2026-11-16 照搬秦简OCR），各用 EXTRA_VOICES 里的默认音色
import { tr } from '../common/Str';

export interface VoiceOption {
  voice: string;
  label: string;
}

export interface VoiceLang {
  /** 朗读稿里的语言代码 */
  lang: string;
  name: string;
  /** 试听念的一句 */
  sample: string;
  options: VoiceOption[];
}

function o(voice: string, label: string): VoiceOption {
  const v: VoiceOption = { voice: voice, label: label };
  return v;
}

/** 设置页能选的语言和音色，每种语言第一个是默认的 */
export const VOICE_LANGS: VoiceLang[] = [
  {
    lang: 'zh', name: 'lang_name_zh', sample: '你好，这是汉埙阅读的朗读试听。', options: [
    o('zh-CN-XiaoxiaoNeural', 'voice_xiaoxiao'),
    o('zh-CN-XiaoyiNeural', 'voice_xiaoyi'),
    o('zh-CN-YunxiNeural', 'voice_yunxi'),
    o('zh-CN-YunjianNeural', 'voice_yunjian'),
    o('zh-CN-YunyangNeural', 'voice_yunyang'),
    o('zh-CN-YunxiaNeural', 'voice_yunxia'),
    o('zh-CN-liaoning-XiaobeiNeural', 'voice_xiaobei'),
    o('zh-CN-shaanxi-XiaoniNeural', 'voice_xiaoni'),
    o('zh-TW-HsiaoChenNeural', 'voice_hsiaochen'),
    o('zh-HK-HiuGaaiNeural', 'voice_hiugaai'),
  ]
  },
  {
    lang: 'en', name: 'lang_name_en', sample: 'Hello, this is a voice preview from HanXun Reader.', options: [
    o('en-US-AnaNeural', 'voice_ana'),
    o('en-US-EmmaMultilingualNeural', 'voice_emma'),
    o('en-US-AvaMultilingualNeural', 'voice_ava'),
    o('en-US-AndrewMultilingualNeural', 'voice_andrew'),
    o('en-US-BrianMultilingualNeural', 'voice_brian'),
    o('en-US-AriaNeural', 'voice_aria'),
    o('en-US-JennyNeural', 'voice_jenny'),
    o('en-US-GuyNeural', 'voice_guy'),
    o('en-GB-SoniaNeural', 'voice_sonia'),
    o('en-GB-RyanNeural', 'voice_ryan'),
  ]
  },
  {
    lang: 'ja', name: 'lang_name_ja', sample: 'こんにちは、漢塤リーダーの音声プレビューです。', options: [
    o('ja-JP-NanamiNeural', 'voice_nanami'),
    o('ja-JP-KeitaNeural', 'voice_keita'),
  ]
  },
  {
    lang: 'ko', name: 'lang_name_ko', sample: '안녕하세요, 한훈 리더의 음성 미리 듣기입니다.', options: [
    o('ko-KR-SunHiNeural', 'voice_sunhi'),
    o('ko-KR-InJoonNeural', 'voice_injoon'),
    o('ko-KR-HyunsuMultilingualNeural', 'voice_hyunsu'),
  ]
  },
  {
    lang: 'es', name: 'lang_name_es', sample: 'Hola, esta es una muestra de voz de HanXun Reader.', options: [
    o('es-ES-XimenaNeural', 'voice_ximena'),
    o('es-MX-DaliaNeural', 'voice_dalia'),
    o('es-ES-ElviraNeural', 'voice_elvira'),
    o('es-US-PalomaNeural', 'voice_paloma'),
    o('es-ES-AlvaroNeural', 'voice_alvaro'),
    o('es-MX-JorgeNeural', 'voice_jorge'),
  ]
  },
  {
    lang: 'fr', name: 'lang_name_fr', sample: 'Bonjour, ceci est un aperçu de la voix de HanXun Reader.', options: [
    o('fr-FR-EloiseNeural', 'voice_eloise'),
    o('fr-FR-DeniseNeural', 'voice_denise'),
    o('fr-FR-VivienneMultilingualNeural', 'voice_vivienne'),
    o('fr-FR-HenriNeural', 'voice_henri'),
    o('fr-FR-RemyMultilingualNeural', 'voice_remy'),
    o('fr-CA-SylvieNeural', 'voice_sylvie'),
  ]
  },
  {
    lang: 'de', name: 'lang_name_de', sample: 'Hallo, dies ist eine Stimmprobe von HanXun Reader.', options: [
    o('de-DE-AmalaNeural', 'voice_amala'),
    o('de-DE-KatjaNeural', 'voice_katja'),
    o('de-DE-SeraphinaMultilingualNeural', 'voice_seraphina'),
    o('de-DE-ConradNeural', 'voice_conrad'),
    o('de-DE-FlorianMultilingualNeural', 'voice_florian'),
    o('de-AT-IngridNeural', 'voice_ingrid'),
    o('de-AT-JonasNeural', 'voice_jonas'),
  ]
  },
  {
    lang: 'ru', name: 'lang_name_ru', sample: 'Здравствуйте, это образец голоса HanXun Reader.', options: [
    o('ru-RU-SvetlanaNeural', 'voice_svetlana'),
    o('ru-RU-DmitryNeural', 'voice_dmitry'),
  ]
  },
];

/** 八种以外认得出的语言（contracts/src/lang.ts 的 EXTRA_LANGS）各用哪个 Edge 音色。照秦简OCR 的 voices.txt 模板
 *  （QinJianOCR-dev 6431110）每种的第一个；这一版设置里不能换，以后要换再在设置里加「其他语言」 */
export const EXTRA_VOICES: Record<string, string> = {
  'it': 'it-IT-ElsaNeural', 'pt': 'pt-BR-FranciscaNeural', 'nl': 'nl-NL-FennaNeural', 'pl': 'pl-PL-ZofiaNeural',
  'tr': 'tr-TR-EmelNeural', 'vi': 'vi-VN-HoaiMyNeural', 'id': 'id-ID-GadisNeural', 'ms': 'ms-MY-YasminNeural',
  'fil': 'fil-PH-BlessicaNeural', 'sv': 'sv-SE-SofieNeural', 'da': 'da-DK-ChristelNeural',
  'nb': 'nb-NO-PernilleNeural', 'fi': 'fi-FI-NooraNeural', 'cs': 'cs-CZ-VlastaNeural', 'sk': 'sk-SK-ViktoriaNeural',
  'ro': 'ro-RO-AlinaNeural', 'hu': 'hu-HU-NoemiNeural', 'hr': 'hr-HR-GabrijelaNeural', 'sl': 'sl-SI-PetraNeural',
  'ca': 'ca-ES-JoanaNeural', 'lt': 'lt-LT-OnaNeural', 'lv': 'lv-LV-EveritaNeural', 'et': 'et-EE-AnuNeural',
  'is': 'is-IS-GudrunNeural', 'sw': 'sw-KE-ZuriNeural', 'uk': 'uk-UA-PolinaNeural', 'bg': 'bg-BG-KalinaNeural',
  'sr': 'sr-RS-SophieNeural', 'kk': 'kk-KZ-AigulNeural', 'mn': 'mn-MN-YesuiNeural', 'ar': 'ar-SA-ZariyahNeural',
  'fa': 'fa-IR-DilaraNeural', 'ur': 'ur-PK-UzmaNeural', 'he': 'he-IL-HilaNeural', 'el': 'el-GR-AthinaNeural',
  'th': 'th-TH-PremwadeeNeural', 'lo': 'lo-LA-KeomanyNeural', 'km': 'km-KH-SreymomNeural', 'my': 'my-MM-NilarNeural',
  'hi': 'hi-IN-SwaraNeural', 'mr': 'mr-IN-AarohiNeural', 'ne': 'ne-NP-HemkalaNeural', 'bn': 'bn-BD-NabanitaNeural',
  'gu': 'gu-IN-DhwaniNeural', 'ta': 'ta-IN-PallaviNeural', 'te': 'te-IN-ShrutiNeural', 'kn': 'kn-IN-SapnaNeural',
  'ml': 'ml-IN-SobhanaNeural', 'si': 'si-LK-ThiliniNeural', 'ka': 'ka-GE-EkaNeural', 'am': 'am-ET-MekdesNeural',
};

function langOf(lang: string): VoiceLang | null {
  const code = lang.toLowerCase().split('-')[0];
  for (const l of VOICE_LANGS) {
    if (l.lang === code) {
      return l;
    }
  }
  return null;
}

/** Edge、Azure 的音色名的样子：zh-CN-XiaoxiaoNeural、zh-CN-liaoning-XiaobeiNeural、en-US-AvaMultilingualNeural */
const VOICE_NAME: RegExp = /^[a-z]{2,3}-[A-Z]{2}(?:-[a-z]+)?-[A-Za-z]+Neural$/;

/** 用户写的音色名收拾一下（去空白），不像音色名的回空字符串 */
export function cleanVoiceName(raw: string): string {
  const v = raw.trim();
  return VOICE_NAME.test(v) ? v : '';
}

/** 这种语言能选的音色：表里的，加上用户自己加的（排在后面） */
export function optionsOf(lang: string, custom: Record<string, string[]>): VoiceOption[] {
  const l = langOf(lang);
  if (l === null) {
    return [];
  }
  const out: VoiceOption[] = l.options.slice();
  const mine = custom[l.lang];
  if (Array.isArray(mine)) {
    for (const v of mine) {
      if (!out.some((x: VoiceOption): boolean => x.voice === v)) {
        out.push(o(v, v));
      }
    }
  }
  return out;
}

/** 是不是用户自己加的 */
export function isCustomVoice(lang: string, voice: string): boolean {
  const l = langOf(lang);
  return l !== null && !l.options.some((x: VoiceOption): boolean => x.voice === voice);
}

/** 这种语言选的是哪个音色：选过、而且还能选的用选的，否则用默认的 */
export function chosenVoice(lang: string, chosen: Record<string, string>, custom: Record<string, string[]>): string {
  const l = langOf(lang);
  if (l === null) {
    return '';
  }
  const v = chosen[l.lang];
  if (typeof v === 'string' && optionsOf(l.lang, custom).some((x: VoiceOption): boolean => x.voice === v)) {
    return v;
  }
  return l.options[0].voice;
}

/** 一句话用哪个音色念：八种用设置里选的，别的认得出的语言用它的默认音色，认不出的按中文 */
export function voiceFor(lang: string, chosen: Record<string, string>, custom: Record<string, string[]>): string {
  const v = chosenVoice(lang, chosen, custom);
  if (v !== '') {
    return v;
  }
  const extra = EXTRA_VOICES[lang];
  return typeof extra === 'string' ? extra : chosenVoice('zh', chosen, custom);
}

export function voiceLabel(lang: string, chosen: Record<string, string>, custom: Record<string, string[]>): string {
  const v = chosenVoice(lang, chosen, custom);
  for (const x of optionsOf(lang, custom)) {
    if (x.voice === v) {
      return tr(x.label);
    }
  }
  return v;
}

function parseObj(raw: string): Record<string, Object> | null {
  let obj: Object | null = null;
  try {
    obj = JSON.parse(raw) as Object;
  } catch (e) {
    return null;
  }
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return null;
  }
  return obj as Record<string, Object>;
}

/** 首选项里存的用户自己加的音色读回来：八种语言之外的、不像音色名的、重复的都扔掉 */
export function parseCustomVoices(raw: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const rec = parseObj(raw);
  if (rec === null) {
    return out;
  }
  for (const l of VOICE_LANGS) {
    const list = rec[l.lang];
    if (!Array.isArray(list)) {
      continue;
    }
    const keep: string[] = [];
    for (const v of list as Object[]) {
      if (typeof v === 'string' && cleanVoiceName(v) !== '' && keep.indexOf(v) < 0 &&
        !l.options.some((x: VoiceOption): boolean => x.voice === v)) {
        keep.push(v);
      }
    }
    if (keep.length > 0) {
      out[l.lang] = keep;
    }
  }
  return out;
}

/** 首选项里存的选择（JSON）读回来：坏了的、认不得的语言、不能选的音色都扔掉 */
export function parseVoices(raw: string, custom: Record<string, string[]>): Record<string, string> {
  const out: Record<string, string> = {};
  const rec = parseObj(raw);
  if (rec === null) {
    return out;
  }
  for (const l of VOICE_LANGS) {
    const v = rec[l.lang];
    if (typeof v === 'string' && optionsOf(l.lang, custom).some((x: VoiceOption): boolean => x.voice === v)) {
      out[l.lang] = v as string;
    }
  }
  return out;
}

/** 语速能调到的范围：0.5 到 3 倍，每格 0.05，照 Readest 的语速尺（作者 2026-11-07 要更多具体的语速）。
 *  Windows 的播放条上是一把能拖的尺；菜单里放不下五十格，列 RATES 这十九档常用的 */
export const RATE_MIN: number = 0.5;
export const RATE_MAX: number = 3.0;
export const RATE_STEP: number = 0.05;
/** 尺上标数字、刻度长一点的几格 */
export const RATE_MARKS: number[] = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0];
/** 菜单里的几档（鸿蒙的播放条和设置、Windows 的设置），默认「稍快」1.15（0002）。原来七档（0.8～2），老设置里存的都还在 */
export const RATES: number[] = [0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1.0, 1.1, 1.15, 1.2, 1.25, 1.3, 1.4, 1.5, 1.75, 2.0, 2.25, 2.5, 3.0];
export const DEFAULT_RATE: number = 1.15;

/** Edge 自己最快念到两倍：prosody 写 +150%、+200% 和 +100% 听着一样快（作者 2026-11-07 在 Windows 上试 2.5、3 倍）。
 *  再快的那一截在本机补：Windows 在 Rust 里不改音高地加快（tauri/host 的 audio::stretch，倍数随意），
 *  鸿蒙交给播放器的倍速（AVPlayer 只认几个固定档，用 1.5 倍那档，Edge 那边相应念慢一点） */
export const EDGE_MAX_RATE: number = 2.0;
export const PLAYER_BOOST: number = 1.5;

/** 鸿蒙：两倍以上时播放器要开几倍速，不到两倍是 1 */
export function playerBoostOf(rate: number): number {
  return rate > EDGE_MAX_RATE ? PLAYER_BOOST : 1;
}

/** 鸿蒙：交给 Edge 的语速。两倍以上时除掉播放器那 1.5 倍（3 倍是 Edge 2 倍乘 1.5，2.25 倍是 Edge 1.5 倍乘 1.5） */
export function edgePartOf(rate: number): number {
  return Math.round(rate / playerBoostOf(rate) * 100) / 100;
}

/** 拖到、存下来的语速收进范围、对齐到一格（0.05），去掉 1.1500000002 这种尾巴 */
export function snapRate(rate: number): number {
  if (!isFinite(rate)) {
    return DEFAULT_RATE;
  }
  const r = Math.min(RATE_MAX, Math.max(RATE_MIN, rate));
  return Math.round(Math.round(r / RATE_STEP) * RATE_STEP * 100) / 100;
}

/** 睡眠定时的几档（分钟）；0 是不定时，-1 是读完这一章就停 */
export const SLEEP_CHOICES: number[] = [0, 15, 30, 45, 60, 90, -1];

export function sleepName(minutes: number): string {
  if (minutes === 0) {
    return tr('sleep_off');
  }
  return minutes < 0 ? tr('sleep_chapter') : tr('n_minutes', minutes);
}

export function rateName(rate: number): string {
  return rate === 1 ? tr('rate_normal') : tr('rate_x', Math.round(rate * 100) / 100);
}

/** 句与句之间停多久（秒，一倍语速时）。Edge 每句自带的静音裁掉以后（Audio.ets），由这里补上一段自然的停顿；
 *  默认 0.15 秒和 Readest 一样。裁剩下的头尾还有约 0.3 秒，所以「紧凑」也不会连成一片 */
export const GAPS: number[] = [0, 0.15, 0.35, 0.6];
export const DEFAULT_GAP: number = 0.15;
const GAP_NAMES: string[] = ['gap_tight', 'gap_natural', 'gap_longer', 'gap_long'];

/** 停顿尺：0～1 秒，每格 0.05 秒；GAPS 那四档是尺上写着名字的刻度（作者 11-07：停顿也做成语速尺那样） */
export const GAP_MIN: number = 0;
export const GAP_MAX: number = 1;
export const GAP_STEP: number = 0.05;

/** 落到停顿尺最近的一格上，出了 0～1 秒就收回来 */
export function snapGap(gap: number): number {
  if (!isFinite(gap)) {
    return DEFAULT_GAP;
  }
  const v = Math.min(GAP_MAX, Math.max(GAP_MIN, gap));
  return Math.round(Math.round(v / GAP_STEP) * GAP_STEP * 100) / 100;
}

export function gapName(gap: number): string {
  const i = GAPS.indexOf(gap);
  return i >= 0 ? tr(GAP_NAMES[i]) : tr('n_seconds', gap);
}

/** 停顿尺上眼下的值：那四档写「自然 · 0.15 秒」，别的格只写秒数 */
export function gapLabel(gap: number): string {
  return GAPS.indexOf(gap) >= 0 ? `${gapName(gap)} · ${tr('n_seconds', gap)}` : tr('n_seconds', gap);
}

/** 句子末尾可能跟着的收尾符号：各种引号、括号、书名号 */
const CLOSERS: string = '"\'”’»›)]}）］｝」』》〉】〕〗〙＂＇';

/** 停顿要加长的句末：问号、叹号（含问叹号 ‽）、单字的省略号 */
const EMPHATIC_MARKS: string = '?!？！‽…⋯';

/** 问号、叹号、省略号结尾的停得长一倍，像念书的人那样让它落地（Readest 也这样做） */
function endsEmphatic(text: string): boolean {
  let end = text.length;
  while (end > 0 && (CLOSERS.indexOf(text.charAt(end - 1)) >= 0 || text.charAt(end - 1).trim() === '')) {
    end--;
  }
  if (end === 0) {
    return false;
  }
  if (EMPHATIC_MARKS.indexOf(text.charAt(end - 1)) >= 0) {
    return true;
  }
  return end >= 3 && text.substring(end - 3, end) === '...';
}

/** 读完 text 这一句以后停几秒。语速快了停顿也短，但比语速缩得慢，不然两倍速时句子连成一片（Readest：rate^0.6） */
export function gapAfter(gap: number, rate: number, text: string): number {
  const scaled = rate > 0 ? gap / Math.pow(rate, 0.6) : gap;
  return endsEmphatic(text) ? scaled * 2 : scaled;
}
