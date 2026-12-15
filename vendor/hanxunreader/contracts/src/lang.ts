// SPDX-License-Identifier: AGPL-3.0-or-later
// 一段文字是哪种语言，粗分到朗读选音色够用：zh、ja、ko、ru，拉丁字母的再分 en、fr、es、de。
// 照搬秦简OCR 的 crates/qj-core/src/lang.rs 里的 detect 和 latin_lang（2026-10-13，提交 07165b1）。

export function detectLang(text: string): 'zh' | 'ja' | 'ko' | 'ru' | 'en' | 'auto' {
  let han = 0
  let kana = 0
  let hangul = 0
  let latin = 0
  let cyrillic = 0
  for (const c of text) {
    const u = c.codePointAt(0)!
    if ((u >= 0x3040 && u <= 0x30ff) || (u >= 0x31f0 && u <= 0x31ff)) kana++
    else if ((u >= 0xac00 && u <= 0xd7af) || (u >= 0x1100 && u <= 0x11ff)) hangul++
    else if ((u >= 0x3400 && u <= 0x4dbf) || (u >= 0x4e00 && u <= 0x9fff) || (u >= 0xf900 && u <= 0xfaff)) han++
    else if (u >= 0x0400 && u <= 0x04ff) cyrillic++
    else if ((u >= 0x41 && u <= 0x5a) || (u >= 0x61 && u <= 0x7a)) latin++
  }
  if (kana > 0 && kana * 5 >= Math.max(han, 1)) return 'ja'
  if (hangul > han) return 'ko'
  if (cyrillic > han && cyrillic > latin) return 'ru'
  if (han >= 2 || (han > 0 && han * 4 >= latin)) return 'zh'
  if (latin > 0) return 'en'
  return 'auto'
}

const EN = new Set(['the', 'and', 'of', 'to', 'is', 'in', 'that', 'it', 'was', 'for', 'with', 'you'])
const FR = new Set(['le', 'la', 'les', 'des', 'est', 'et', 'une', 'que', 'pour', 'dans', 'qui', 'pas', 'sur', 'avec'])
const ES = new Set(['el', 'los', 'las', 'del', 'y', 'en', 'una', 'es', 'por', 'con', 'para', 'que', 'se', 'lo'])
const DE = new Set(['der', 'die', 'das', 'und', 'ist', 'nicht', 'ein', 'eine', 'mit', 'zu', 'den', 'ich'])

/** 拉丁字母文字里再分英、法、西、德：看特有字母和高频虚词，打平时算英文 */
export function latinLang(text: string): 'en' | 'fr' | 'es' | 'de' {
  const low = text.toLowerCase()
  const score = [0, 0, 0, 0] // en, fr, es, de
  for (const c of low) {
    if ('ñ¿¡áíóú'.includes(c)) score[2]! += 3
    else if ('èêàùçœâîôûëï'.includes(c)) score[1]! += 3
    else if (c === 'é') {
      score[1]! += 1
      score[2]! += 1
    } else if ('äöüß'.includes(c)) score[3]! += 3
  }
  for (const w of low.split(/[^\p{Alphabetic}]+/u)) {
    if (EN.has(w)) score[0]! += 2
    if (FR.has(w)) score[1]! += 2
    if (ES.has(w)) score[2]! += 2
    if (DE.has(w)) score[3]! += 2
  }
  let best = 0
  // 和 Rust 的 max_by_key 一样：打平时英文优先，其余打平的取靠后的
  for (let i = 1; i < 4; i++) if (score[i]! > score[best]! || (score[i] === score[best] && best !== 0)) best = i
  return score[best] === 0 ? 'en' : (['en', 'fr', 'es', 'de'] as const)[best]!
}

// ---------------- 八种以外的语言 ----------------
// 照搬秦简OCR 的 speech_lang_among（crates/qj-core/src/lang.rs，QinJianOCR-dev 6431110，2026-11-16）：
// 先按文字区（拉丁、西里尔、阿拉伯、天城文……）取最多的一种；拉丁、西里尔字母里其他语言要比英法西德（俄）
// 「严格更高分、而且至少 4 分」才算，所以英法西德俄的句子照旧（语料测试 contracts/test/lang-corpus.test.ts 看着）；
// 别的文字在那几种语言里挑。秦简OCR 要用户在 voices.txt 里配了音色才认那种语言，汉埙给每种都备了 Edge 的默认音色
// （shared/tts/Voices.ts 的 EXTRA_VOICES），所以全部都认。旁遮普文、亚美尼亚文 Edge 没有音色，不认。

/** 朗读用的语言：zh、ja、ko、ru、en、fr、es、de（只看这八种，和原来一样） */
export function speechLang(text: string): string {
  const d = detectLang(text)
  return d === 'zh' || d === 'ja' || d === 'ko' || d === 'ru' ? d : latinLang(text)
}

/** 八种以外认得出的语言（每种都有 Edge 的默认音色） */
export const EXTRA_LANGS: readonly string[] = [
  'it', 'pt', 'nl', 'pl', 'tr', 'vi', 'id', 'ms', 'fil', 'sv', 'da', 'nb', 'fi', 'cs', 'sk', 'ro', 'hu', 'hr', 'sl', 'ca',
  'lt', 'lv', 'et', 'is', 'sw', 'uk', 'bg', 'sr', 'kk', 'mn', 'ar', 'fa', 'ur', 'he', 'el', 'th', 'lo', 'km', 'my', 'hi',
  'mr', 'ne', 'bn', 'gu', 'ta', 'te', 'kn', 'ml', 'si', 'ka', 'am',
]

type Script = 'latin' | 'cyrillic' | 'arabic' | 'hebrew' | 'greek' | 'thai' | 'lao' | 'khmer' | 'myanmar' | 'devanagari' | 'bengali'
  | 'gurmukhi' | 'gujarati' | 'tamil' | 'telugu' | 'kannada' | 'malayalam' | 'sinhala' | 'georgian' | 'armenian' | 'ethiopic'

/** 和秦简OCR 的 SCRIPTS 同一个先后：两种文字一样多时取靠前的 */
const SCRIPT_RANGES: [Script, [number, number][]][] = [
  ['latin', [[0x41, 0x5a], [0x61, 0x7a], [0xc0, 0xd6], [0xd8, 0xf6], [0xf8, 0x24f], [0x1e00, 0x1eff]]],
  ['cyrillic', [[0x400, 0x52f]]],
  ['arabic', [[0x600, 0x6ff], [0x750, 0x77f], [0x8a0, 0x8ff], [0xfb50, 0xfdff], [0xfe70, 0xfeff]]],
  ['hebrew', [[0x590, 0x5ff]]],
  ['greek', [[0x370, 0x3ff], [0x1f00, 0x1fff]]],
  ['thai', [[0xe00, 0xe7f]]],
  ['lao', [[0xe80, 0xeff]]],
  ['khmer', [[0x1780, 0x17ff]]],
  ['myanmar', [[0x1000, 0x109f]]],
  ['devanagari', [[0x900, 0x97f]]],
  ['bengali', [[0x980, 0x9ff]]],
  ['gurmukhi', [[0xa00, 0xa7f]]],
  ['gujarati', [[0xa80, 0xaff]]],
  ['tamil', [[0xb80, 0xbff]]],
  ['telugu', [[0xc00, 0xc7f]]],
  ['kannada', [[0xc80, 0xcff]]],
  ['malayalam', [[0xd00, 0xd7f]]],
  ['sinhala', [[0xd80, 0xdff]]],
  ['georgian', [[0x10a0, 0x10ff]]],
  ['armenian', [[0x530, 0x58f]]],
  ['ethiopic', [[0x1200, 0x139f]]],
]

function scriptIndex(u: number): number {
  for (let i = 0; i < SCRIPT_RANGES.length; i++) {
    for (const [a, b] of SCRIPT_RANGES[i]![1]) if (u >= a && u <= b) return i
  }
  return -1
}

/** 一种语言的特征：特有字母（和分数）、特有的字母组合（和分数）、高频虚词（出现一次 +2） */
interface Feat { code: string; chars: [string, number][]; grams: [string, number][]; words: string[] }
const ft = (code: string, chars: [string, number][], words: string[], grams: [string, number][] = []): Feat => ({ code, chars, grams, words })

/** 其他语言至少要有这么多分（大约两处证据）才可能胜出：短句里碰巧撞上一个虚词不算 */
const MIN_EXTRA = 4

// 和德文共用的 ä ö ü、和西班牙文共用的 á í ó ú 等，分数和内置语言取齐：共用的字母互相抵消，靠各自特有的字母、
// 字母组合和虚词分高下。和英法西德撞车的单字母、短虚词（a、je、no、il、un……）不收。
const LATIN_FEATS: Feat[] = [
  ft('it', [['ì', 3], ['ò', 3], ['è', 3], ['à', 2], ['ù', 2], ['é', 1]], ['di', 'che', 'non', 'per', 'sono', 'della', 'gli', 'è', 'del', 'nel', 'questo', 'questa', 'anche', 'più', 'ci', 'ha', 'era', 'da', 'le', 'la', 'sue', 'suo', 'sua', 'quando', 'dove', 'perché', 'molto', 'tutto', 'così', 'ancora', 'cosa', 'mia', 'vuoi'], [['cch', 2], ['zz', 1], ['gli', 1]]),
  ft('pt', [['ã', 5], ['õ', 5], ['ç', 2], ['â', 2], ['ê', 2], ['ô', 2], ['á', 3], ['í', 3], ['ó', 3], ['ú', 3], ['é', 1], ['à', 1]], ['não', 'uma', 'da', 'dos', 'das', 'na', 'ao', 'os', 'ele', 'ela', 'isso', 'muito', 'também', 'você', 'mas', 'foi', 'são', 'está', 'em', 'com', 'quando', 'eu', 'fica', 'minha', 'meu'], [['lh', 2], ['nh', 2], ['ção', 3], ['ões', 3]]),
  ft('nl', [['ë', 1]], ['het', 'een', 'van', 'niet', 'ik', 'zijn', 'voor', 'wat', 'ook', 'maar', 'nog', 'dit', 'bij', 'naar', 'heeft', 'geen', 'wordt', 'hij', 'ze', 'aan', 'dan', 'werd', 'deze', 'wij', 'toen', 'weet'], [['ij', 2]]),
  ft('pl', [['ą', 3], ['ć', 3], ['ę', 3], ['ł', 3], ['ń', 3], ['ś', 3], ['ź', 3], ['ż', 3], ['ó', 3]], ['nie', 'się', 'że', 'jest', 'na', 'w', 'z', 'jak', 'ale', 'co', 'tak', 'jego', 'był', 'była', 'przez', 'od', 'po', 'dla', 'już', 'wiem', 'masz']),
  ft('tr', [['ğ', 4], ['ı', 4], ['ş', 4], ['ö', 3], ['ü', 3], ['ç', 2], ['â', 1], ['î', 1], ['û', 1]], ['bir', 've', 'bu', 'için', 'ile', 'çok', 'ama', 'olarak', 'gibi', 'daha', 'değil', 'ben', 'var', 'yok']),
  ft('vi', [['ă', 4], ['đ', 4], ['ơ', 4], ['ư', 4], ['â', 1], ['ê', 1], ['ô', 1]], ['và', 'của', 'là', 'có', 'không', 'những', 'một', 'được', 'cho', 'người', 'đã', 'này', 'trong', 'với', 'các', 'tôi', 'bạn']),
  ft('id', [], ['yang', 'dan', 'di', 'ini', 'itu', 'dengan', 'untuk', 'tidak', 'dari', 'dalam', 'akan', 'pada', 'ada', 'juga', 'saya', 'kami', 'bisa', 'karena', 'sudah', 'sangat', 'adalah', 'tapi', 'tahu', 'apa']),
  ft('ms', [], ['yang', 'dan', 'di', 'ini', 'itu', 'dengan', 'untuk', 'tidak', 'dari', 'dalam', 'akan', 'pada', 'ada', 'juga', 'saya', 'kami', 'boleh', 'kerana', 'sudah', 'sangat', 'ialah', 'tak', 'daripada', 'tetapi', 'tahu', 'apa']),
  ft('fil', [], ['ang', 'ng', 'mga', 'sa', 'na', 'ay', 'ako', 'hindi', 'siya', 'ito', 'kung', 'ko', 'mo', 'niya', 'naman', 'lang', 'ka', 'ano', 'pero']),
  ft('sv', [['å', 3], ['ä', 3], ['ö', 3]], ['och', 'att', 'det', 'är', 'som', 'på', 'för', 'med', 'inte', 'jag', 'har', 'av', 'till', 'om', 'var', 'hon', 'han', 'vad', 'ska', 'när', 'hade', 'kan', 'så', 'också', 'sig', 'mycket', 'bara']),
  ft('da', [['æ', 4], ['ø', 4], ['å', 2]], ['og', 'det', 'er', 'til', 'på', 'af', 'ikke', 'jeg', 'med', 'som', 'har', 'mig', 'hvad', 'nu', 'var', 'efter', 'ved', 'vil']),
  ft('nb', [['æ', 4], ['ø', 4], ['å', 2]], ['og', 'det', 'er', 'til', 'på', 'av', 'ikke', 'jeg', 'med', 'som', 'har', 'meg', 'hva', 'nå', 'var', 'etter', 'vet', 'skal']),
  ft('fi', [['ä', 3], ['ö', 3], ['y', 1]], ['ja', 'ei', 'että', 'oli', 'hän', 'mutta', 'kun', 'tai', 'niin', 'joka', 'ovat', 'myös', 'sen', 'ole', 'jo', 'mitä'], [['aa', 1], ['ee', 1], ['ii', 1], ['oo', 1], ['uu', 1], ['yy', 1], ['ää', 1], ['öö', 1]]),
  ft('cs', [['ě', 4], ['ř', 4], ['ů', 4], ['č', 2], ['š', 2], ['ž', 2], ['ď', 2], ['ť', 2], ['ň', 2], ['ý', 2], ['á', 3], ['í', 3], ['ú', 3], ['é', 1]], ['že', 'jsem', 'není', 'jak', 'ale', 'by', 'už', 'byl', 'byla', 'jsou', 'co', 'tím', 'když', 'také', 'nevím', 'v', 'z']),
  ft('sk', [['ľ', 4], ['ĺ', 4], ['ŕ', 4], ['ô', 3], ['č', 2], ['š', 2], ['ž', 2], ['ď', 2], ['ť', 2], ['ň', 2], ['ý', 2], ['á', 3], ['í', 3], ['ú', 3], ['é', 1]], ['že', 'som', 'nie', 'ako', 'ale', 'by', 'už', 'bol', 'bola', 'sú', 'čo', 'tým', 'keď', 'aj', 'neviem', 'v', 'z']),
  ft('ro', [['ă', 4], ['ș', 4], ['ş', 4], ['ț', 4], ['ţ', 4], ['â', 2], ['î', 2]], ['și', 'şi', 'în', 'cu', 'nu', 'pe', 'este', 'care', 'mai', 'să', 'din', 'fost', 'dar', 'voi']),
  ft('hu', [['ő', 5], ['ű', 5], ['ö', 3], ['ü', 3], ['á', 3], ['í', 3], ['ó', 3], ['ú', 3], ['é', 1]], ['az', 'és', 'hogy', 'nem', 'egy', 'van', 'meg', 'csak', 'már', 'volt', 'ez', 'mire']),
  ft('hr', [['ć', 4], ['đ', 4], ['č', 2], ['š', 2], ['ž', 2]], ['što', 'koji', 'kao', 'ali', 'sam', 'bio', 'nije', 'samo', 'ovo', 'biti', 'će', 'već', 'znam', 'ću', 'iz']),
  ft('sl', [['č', 2], ['š', 2], ['ž', 2]], ['in', 'ki', 'pa', 'tudi', 'ali', 'sem', 'bil', 'kot', 'že', 'kaj', 'bom', 'ampak', 'vem', 'iz', 'zelo']),
  ft('ca', [['ò', 3], ['ï', 3], ['è', 3], ['à', 2], ['é', 1], ['í', 3], ['ó', 3], ['ú', 3], ['ç', 3], ['·', 5]], ['els', 'amb', 'és', 'per', 'al', 'als', 'dels', 'aquest', 'aquesta', 'però', 'molt', 'també', 'perquè', 'una', 'del', 'va', 'quan', 'feia'], [['ny', 1], ['tx', 2], ['tg', 2]]),
  ft('lt', [['ė', 4], ['į', 4], ['ų', 4], ['ą', 2], ['ę', 2], ['ū', 2], ['č', 1], ['š', 1], ['ž', 1]], ['ir', 'kad', 'yra', 'buvo', 'su', 'iš', 'tai', 'jis', 'ji', 'į', 'bet', 'kas', 'ką', 'aš', 'labai', 'nėra']),
  ft('lv', [['ā', 3], ['ē', 3], ['ī', 3], ['ū', 3], ['ģ', 4], ['ķ', 4], ['ļ', 4], ['ņ', 4], ['č', 1], ['š', 1], ['ž', 1]], ['ir', 'ka', 'bija', 'ar', 'uz', 'par', 'tas', 'viņš', 'bet', 'ko', 'šis', 'šī', 'kas']),
  ft('et', [['õ', 5], ['ä', 3], ['ö', 3], ['ü', 3]], ['ja', 'ei', 'et', 'see', 'oli', 'ka', 'mis', 'kui', 'ta', 'ma', 'aga', 'mida']),
  ft('is', [['ð', 5], ['þ', 5], ['æ', 2], ['á', 1], ['é', 1], ['í', 1], ['ó', 1], ['ú', 1], ['ý', 1], ['ö', 1]], ['og', 'að', 'er', 'í', 'á', 'það', 'var', 'ekki', 'sem', 'við', 'frá', 'ég']),
  ft('sw', [], ['na', 'ya', 'wa', 'kwa', 'ni', 'za', 'katika', 'kuwa', 'hii', 'cha', 'kama', 'lakini', 'sana', 'yake', 'huu', 'nini', 'habari']),
]

const CYRILLIC_FEATS: Feat[] = [
  ft('uk', [['ї', 4], ['є', 4], ['ґ', 4], ['і', 2]], ['і', 'та', 'що', 'це', 'як', 'він', 'вона', 'був', 'була', 'від', 'для', 'але', 'ти']),
  ft('bg', [['ѝ', 4]], ['е', 'са', 'съм', 'ще', 'това', 'като', 'във', 'със', 'към', 'който', 'която', 'които', 'бе', 'но', 'какво', 'знам', 'тук', 'сега', 'трябва', 'беше', 'има', 'ли', 'ги', 'когато', 'си', 'вече']),
  ft('sr', [['ђ', 4], ['ћ', 4], ['џ', 4], ['љ', 3], ['њ', 3], ['ј', 3]], ['је', 'и', 'у', 'да', 'се', 'за', 'су', 'од', 'који', 'као', 'али', 'шта']),
  ft('kk', [['ә', 4], ['ғ', 4], ['қ', 4], ['ң', 4], ['ұ', 4], ['һ', 4], ['ө', 2], ['ү', 2], ['і', 2], ['ы', 3]], ['және', 'бұл', 'мен', 'деп', 'бір', 'бірақ']),
  ft('mn', [['ө', 4], ['ү', 4], ['э', 3], ['ы', 3]], ['бол', 'энэ', 'нь', 'юм', 'байна', 'болон', 'гэж', 'би', 'гэхдээ']),
]

/** 俄文自己的特征（和上面的比，俄文更像就还按俄文） */
const RU_FEAT: Feat = ft('ru', [['ы', 3], ['э', 3], ['ё', 3]], ['и', 'в', 'не', 'на', 'что', 'он', 'я', 'с', 'как', 'это', 'по', 'но', 'она', 'из', 'был', 'была', 'уже'])

/** 别的文字：这种文字下可能的语言（排在前面的是默认）和区分的特征 */
const OTHER_FEATS: Partial<Record<Script, Feat[]>> = {
  arabic: [
    ft('ar', [['ة', 3], ['ي', 2], ['ك', 2], ['ى', 2]], ['في', 'من', 'على', 'إلى', 'التي', 'الذي', 'أن', 'هذا', 'هذه']),
    ft('fa', [['پ', 3], ['چ', 3], ['ژ', 4], ['گ', 3], ['ی', 2], ['ک', 2]], ['است', 'این', 'را', 'که', 'از', 'با', 'می', 'برای', 'یک']),
    ft('ur', [['ے', 5], ['ٹ', 5], ['ڈ', 5], ['ڑ', 5], ['ں', 5], ['ھ', 3], ['ہ', 3], ['ی', 1], ['ک', 1]], ['ہے', 'کی', 'کے', 'میں', 'اور', 'یہ', 'سے', 'کا']),
  ],
  devanagari: [
    ft('hi', [], ['है', 'और', 'के', 'की', 'में', 'का', 'से', 'यह', 'नहीं', 'हैं', 'था', 'थी']),
    ft('mr', [['ळ', 3]], ['आहे', 'आणि', 'हे', 'या', 'की', 'ते', 'मी', 'नाही', 'होते', 'चा', 'ची', 'चे']),
    ft('ne', [], ['छ', 'छन्', 'र', 'यो', 'गर्न', 'भएको', 'पनि', 'थियो', 'हो', 'लागि']),
  ],
  hebrew: [ft('he', [], [])], greek: [ft('el', [], [])], thai: [ft('th', [], [])], lao: [ft('lo', [], [])], khmer: [ft('km', [], [])],
  myanmar: [ft('my', [], [])], bengali: [ft('bn', [], [])], gurmukhi: [ft('pa', [], [])], gujarati: [ft('gu', [], [])],
  tamil: [ft('ta', [], [])], telugu: [ft('te', [], [])], kannada: [ft('kn', [], [])], malayalam: [ft('ml', [], [])],
  sinhala: [ft('si', [], [])], georgian: [ft('ka', [], [])], armenian: [ft('hy', [], [])], ethiopic: [ft('am', [], [])],
}

/** 和秦简OCR 一样按「不是字母」切词（数字、标点都算分隔） */
const wordsOf = (low: string): string[] => low.split(/[^\p{Alphabetic}]+/u).filter(w => w !== '')

function featScore(f: Feat, low: string, words: string[]): number {
  let s = 0
  for (const c of low) {
    const hit = f.chars.find(([fc]) => fc === c)
    if (hit) s += hit[1]
  }
  if (f.code === 'vi') {
    // 越南文带声调的字母集中在 U+1EA0–U+1EF9
    for (const c of low) {
      const u = c.codePointAt(0)!
      if (u >= 0x1ea0 && u <= 0x1ef9) s += 3
    }
  }
  for (const [g, w] of f.grams) s += w * (low.split(g).length - 1)
  for (const w of words) if (f.words.includes(w)) s += 2
  return s
}

/** 内置的英法西德四种的分数，和 latinLang 的算法一样 */
function latin4Scores(low: string, words: string[]): number[] {
  const score = [0, 0, 0, 0]
  for (const c of low) {
    if ('ñ¿¡áíóú'.includes(c)) score[2]! += 3
    else if ('èêàùçœâîôûëï'.includes(c)) score[1]! += 3
    else if (c === 'é') {
      score[1]! += 1
      score[2]! += 1
    } else if ('äöüß'.includes(c)) score[3]! += 3
  }
  for (const w of words) {
    if (EN.has(w)) score[0]! += 2
    if (FR.has(w)) score[1]! += 2
    if (ES.has(w)) score[2]! += 2
    if (DE.has(w)) score[3]! += 2
  }
  return score
}

/**
 * 朗读用的语言，八种之外也认 extra 里的（默认是 EXTRA_LANGS 全部）。extra 是空的时和 speechLang 一模一样；
 * 其他语言只有比内置语言更像时才胜出，打平、认不出都照原来的规则，不会因为多认几种语言就把英法西德读错。
 */
export function speechLangAmong(text: string, extra: readonly string[] = EXTRA_LANGS): string {
  const base = speechLang(text)
  if (extra.length === 0) return base
  const d = detectLang(text)
  if (d === 'zh' || d === 'ja' || d === 'ko') return base
  const counts = new Array<number>(SCRIPT_RANGES.length).fill(0)
  for (const c of text) {
    const i = scriptIndex(c.codePointAt(0)!)
    if (i >= 0) counts[i]!++
  }
  let bi = 0
  for (let i = 1; i < counts.length; i++) if (counts[i]! > counts[bi]!) bi = i
  if (counts[bi] === 0) return base
  const script = SCRIPT_RANGES[bi]![0]
  const low = text.toLowerCase()
  const words = wordsOf(low)
  const on = (f: Feat): boolean => extra.includes(f.code)
  if (script === 'latin' || script === 'cyrillic') {
    let best: [string, number]
    if (script === 'latin') {
      const s4 = latin4Scores(low, words)
      let b = 0
      for (let i = 1; i < 4; i++) if (s4[i]! > s4[b]! || (s4[i] === s4[b] && b !== 0)) b = i
      best = [(['en', 'fr', 'es', 'de'] as const)[b]!, s4[b]!]
    } else best = ['ru', featScore(RU_FEAT, low, words)]
    for (const f of (script === 'latin' ? LATIN_FEATS : CYRILLIC_FEATS).filter(on)) {
      const s = featScore(f, low, words)
      if (s > best[1] && s >= MIN_EXTRA) best = [f.code, s]
    }
    return best[0]
  }
  // 这种文字只对应几种语言：在认的里面挑；一个都不认就照原来的规则
  const cands = (OTHER_FEATS[script] ?? []).filter(on)
  if (cands.length === 0) return base
  if (cands.length === 1) return cands[0]!.code
  let best: [string, number] = ['', -1]
  for (const f of cands) {
    const s = featScore(f, low, words)
    if (s > best[1]) best = [f.code, s]
  }
  return best[0]
}
