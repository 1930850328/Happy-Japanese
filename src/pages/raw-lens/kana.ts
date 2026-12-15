/** 字符分类 + 片假名 → 罗马音解码。纯函数，零依赖。 */

export function isKanji(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0
  return (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || ch === '々' || ch === '〆' || ch === 'ヶ'
}

export function isHiragana(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0
  return c >= 0x3041 && c <= 0x309f
}

export function isKatakana(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0
  return (c >= 0x30a1 && c <= 0x30fa) || ch === 'ー' || ch === 'ヽ' || ch === 'ヾ'
}

export function isLatin(ch: string): boolean {
  return /[0-9A-Za-z０-９Ａ-Ｚａ-ｚ%％.+\-:：/@#＃]/.test(ch)
}

export function hasKanji(text: string): boolean {
  return [...text].some(isKanji)
}

export function isAllKatakana(text: string): boolean {
  return text.length > 0 && [...text].every(isKatakana)
}

/** 基础 46 片假名。 */
const BASE: Record<string, string> = {
  ア: 'a', イ: 'i', ウ: 'u', エ: 'e', オ: 'o',
  カ: 'ka', キ: 'ki', ク: 'ku', ケ: 'ke', コ: 'ko',
  サ: 'sa', シ: 'shi', ス: 'su', セ: 'se', ソ: 'so',
  タ: 'ta', チ: 'chi', ツ: 'tsu', テ: 'te', ト: 'to',
  ナ: 'na', ニ: 'ni', ヌ: 'nu', ネ: 'ne', ノ: 'no',
  ハ: 'ha', ヒ: 'hi', フ: 'fu', ヘ: 'he', ホ: 'ho',
  マ: 'ma', ミ: 'mi', ム: 'mu', メ: 'me', モ: 'mo',
  ヤ: 'ya', ユ: 'yu', ヨ: 'yo',
  ラ: 'ra', リ: 'ri', ル: 'ru', レ: 're', ロ: 'ro',
  ワ: 'wa', ヲ: 'o', ン: 'n',
}

/** 浊音 / 半浊音。 */
const VOICED: Record<string, string> = {
  ガ: 'ga', ギ: 'gi', グ: 'gu', ゲ: 'ge', ゴ: 'go',
  ザ: 'za', ジ: 'ji', ズ: 'zu', ゼ: 'ze', ゾ: 'zo',
  ダ: 'da', ヂ: 'ji', ヅ: 'zu', デ: 'de', ド: 'do',
  バ: 'ba', ビ: 'bi', ブ: 'bu', ベ: 'be', ボ: 'bo',
  パ: 'pa', ピ: 'pi', プ: 'pu', ペ: 'pe', ポ: 'po',
  ヴ: 'vu',
}

/** 拗音与外来语专用组合。 */
const COMBO: Record<string, string> = {
  キャ: 'kya', キュ: 'kyu', キョ: 'kyo', シャ: 'sha', シュ: 'shu', ショ: 'sho', シェ: 'she',
  チャ: 'cha', チュ: 'chu', チョ: 'cho', チェ: 'che', ニャ: 'nya', ニュ: 'nyu', ニョ: 'nyo',
  ヒャ: 'hya', ヒュ: 'hyu', ヒョ: 'hyo', ミャ: 'mya', ミュ: 'myu', ミョ: 'myo',
  リャ: 'rya', リュ: 'ryu', リョ: 'ryo', ギャ: 'gya', ギュ: 'gyu', ギョ: 'gyo',
  ジャ: 'ja', ジュ: 'ju', ジョ: 'jo', ジェ: 'je', ビャ: 'bya', ビュ: 'byu', ビョ: 'byo',
  ピャ: 'pya', ピュ: 'pyu', ピョ: 'pyo',
  ファ: 'fa', フィ: 'fi', フェ: 'fe', フォ: 'fo', フュ: 'fyu',
  ティ: 'ti', ディ: 'di', トゥ: 'tu', ドゥ: 'du', デュ: 'dyu', テュ: 'tyu',
  ウィ: 'wi', ウェ: 'we', ウォ: 'wo', ヴァ: 'va', ヴィ: 'vi', ヴェ: 've', ヴォ: 'vo',
  ツァ: 'tsa', ツェ: 'tse', ツォ: 'tso', クォ: 'kwo', グァ: 'gwa',
}

const SMALL: Record<string, string> = { ァ: 'a', ィ: 'i', ゥ: 'u', ェ: 'e', ォ: 'o', ャ: 'ya', ュ: 'yu', ョ: 'yo' }

function hiraToKata(text: string): string {
  return [...text]
    .map((ch) => {
      const c = ch.codePointAt(0) ?? 0
      return c >= 0x3041 && c <= 0x3096 ? String.fromCodePoint(c + 0x60) : ch
    })
    .join('')
}

export type RomajiPart = { kana: string; romaji: string }

/**
 * 逐拍对照：テンション → テ/te ン/n ショ/sho ン/n。
 * 促音 ッ 记成下一拍的首辅音，长音 ー 记成前一拍的元音。
 */
export function romajiParts(text: string): RomajiPart[] {
  const src = hiraToKata(text)
  const parts: RomajiPart[] = []
  const pendingDouble: number[] = []
  for (let i = 0; i < src.length; i += 1) {
    const two = src.slice(i, i + 2)
    const one = src[i]
    if (COMBO[two]) {
      parts.push({ kana: text.slice(i, i + 2), romaji: COMBO[two] })
      i += 1
    } else if (one === 'ッ') {
      pendingDouble.push(parts.length)
      parts.push({ kana: text[i], romaji: '' })
      continue
    } else if (one === 'ー') {
      const prev = parts[parts.length - 1]?.romaji ?? ''
      parts.push({ kana: text[i], romaji: prev ? prev[prev.length - 1] : '-' })
    } else {
      const syllable = BASE[one] ?? VOICED[one] ?? SMALL[one]
      if (!syllable) continue
      parts.push({ kana: text[i], romaji: syllable })
    }
    const current = parts[parts.length - 1].romaji
    while (pendingDouble.length > 0) parts[pendingDouble.pop() as number].romaji = current[0] ?? ''
  }
  return parts.filter((part) => part.romaji !== '')
}

/**
 * 按拍切开的罗马音解码条，例如 テンション → te-n-sho-n。
 * 目的是帮中文母语者「读出来猜英文」，不是发音教学。
 */
export function toRomaji(text: string): string {
  return romajiParts(text)
    .map((part) => part.romaji)
    .join('-')
}

/** 46 个基础片假名（浊音、半浊音、小写都归到它的本体）。 */
export const BASE_KATAKANA: string[] = Object.keys(BASE)

const TO_BASE: Record<string, string> = {
  ガ: 'カ', ギ: 'キ', グ: 'ク', ゲ: 'ケ', ゴ: 'コ', ザ: 'サ', ジ: 'シ', ズ: 'ス', ゼ: 'セ', ゾ: 'ソ',
  ダ: 'タ', ヂ: 'チ', ヅ: 'ツ', デ: 'テ', ド: 'ト', バ: 'ハ', ビ: 'ヒ', ブ: 'フ', ベ: 'ヘ', ボ: 'ホ',
  パ: 'ハ', ピ: 'ヒ', プ: 'フ', ペ: 'ヘ', ポ: 'ホ', ヴ: 'ウ',
}

/** 一个词用到了哪些基础片假名（小写假名不算认过本体）。 */
export function baseKatakanaOf(word: string): string[] {
  return [...word].map((ch) => TO_BASE[ch] ?? ch).filter((ch) => ch in BASE)
}

export const A_ROW = 'あかがさざただなはばぱまやらわ'
export const I_ROW = 'いきぎしじちぢにひびぴみり'
export const U_ROW = 'うくぐすずつづぬふぶぷむゆる'
export const E_ROW = 'えけげせぜてでねへべぺめれ'
export const O_ROW = 'おこごそぞとどのほぼぽもよろ'
