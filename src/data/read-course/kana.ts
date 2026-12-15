/** 假名基础数据：罗马字、来源汉字（记忆钩）、清浊对应。纯数据 + 纯函数，课程页面与校验脚本共用。 */

const HIRA_BASE: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'o', ん: 'n',
}

const HIRA_VOICED: Record<string, string> = {
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
}

/** 浊音 / 半浊音 / 小字 → 它的清音原字（平假名）。用于「认原字加两点」的负荷折算。 */
export const KANA_BASE_OF: Record<string, string> = {
  が: 'か', ぎ: 'き', ぐ: 'く', げ: 'け', ご: 'こ',
  ざ: 'さ', じ: 'し', ず: 'す', ぜ: 'せ', ぞ: 'そ',
  だ: 'た', ぢ: 'ち', づ: 'つ', で: 'て', ど: 'と',
  ば: 'は', び: 'ひ', ぶ: 'ふ', べ: 'へ', ぼ: 'ほ',
  ぱ: 'は', ぴ: 'ひ', ぷ: 'ふ', ぺ: 'へ', ぽ: 'ほ',
  っ: 'つ', ゃ: 'や', ゅ: 'ゆ', ょ: 'よ',
  ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お',
}

const SMALL_Y: Record<string, string> = { ゃ: 'ya', ゅ: 'yu', ょ: 'yo' }
const SMALL_VOWEL: Record<string, string> = { ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o' }

/** 平假名的来源汉字（草书演变）。 */
export const HIRA_ORIGIN: Record<string, string> = {
  あ: '安', い: '以', う: '宇', え: '衣', お: '於',
  か: '加', き: '幾', く: '久', け: '計', こ: '己',
  さ: '左', し: '之', す: '寸', せ: '世', そ: '曽',
  た: '太', ち: '知', つ: '川', て: '天', と: '止',
  な: '奈', に: '仁', ぬ: '奴', ね: '祢', の: '乃',
  は: '波', ひ: '比', ふ: '不', へ: '部', ほ: '保',
  ま: '末', み: '美', む: '武', め: '女', も: '毛',
  や: '也', ゆ: '由', よ: '与',
  ら: '良', り: '利', る: '留', れ: '礼', ろ: '呂',
  わ: '和', を: '遠', ん: '无',
}

/** 片假名的来源汉字（取楷书的一部分）。 */
export const KATA_ORIGIN: Record<string, string> = {
  ア: '阿', イ: '伊', ウ: '宇', エ: '江', オ: '於',
  カ: '加', キ: '幾', ク: '久', ケ: '介', コ: '己',
  サ: '散', シ: '之', ス: '須', セ: '世', ソ: '曽',
  タ: '多', チ: '千', ツ: '川', テ: '天', ト: '止',
  ナ: '奈', ニ: '二', ヌ: '奴', ネ: '祢', ノ: '乃',
  ハ: '八', ヒ: '比', フ: '不', ヘ: '部', ホ: '保',
  マ: '末', ミ: '三', ム: '牟', メ: '女', モ: '毛',
  ヤ: '也', ユ: '由', ヨ: '與',
  ラ: '良', リ: '利', ル: '流', レ: '礼', ロ: '呂',
  ワ: '和', ヲ: '乎', ン: '尓',
}

export const HIRAGANA_46 = Object.keys(HIRA_BASE)
export const KATAKANA_46 = Object.keys(KATA_ORIGIN)

export function isHiragana(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0
  return c >= 0x3041 && c <= 0x3096
}

export function isKatakana(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0
  return c >= 0x30a1 && c <= 0x30fa
}

/** 平假名 / 片假名（长音符 ー 不算假名字，跟随片假名整体解锁）。 */
export function isKana(ch: string): boolean {
  return isHiragana(ch) || isKatakana(ch)
}

export function isKanji(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0
  return (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || ch === '々'
}

export function hasKanji(text: string): boolean {
  return [...text].some(isKanji)
}

export function isAllKana(text: string): boolean {
  const chars = [...text]
  return chars.length > 0 && chars.every((ch) => isKana(ch) || ch === 'ー')
}

export function kataToHira(text: string): string {
  return [...text]
    .map((ch) => (isKatakana(ch) && ch !== 'ヴ' ? String.fromCodePoint((ch.codePointAt(0) ?? 0) - 0x60) : ch))
    .join('')
}

/** 清音原字：浊音、小字 → 原字；其余返回自身。片假名先折成平假名再查，结果按原字符集返回。 */
export function kanaBaseOf(ch: string): string {
  if (isKatakana(ch)) {
    const base = KANA_BASE_OF[kataToHira(ch)]
    return base ? String.fromCodePoint((base.codePointAt(0) ?? 0) + 0x60) : ch
  }
  return KANA_BASE_OF[ch] ?? ch
}

/** 单个假名的罗马字（不处理拗音、促音组合）。 */
export function kanaRomaji(ch: string): string {
  const h = kataToHira(ch)
  if (h === 'っ') return '(顿)'
  return HIRA_BASE[h] ?? HIRA_VOICED[h] ?? SMALL_Y[h] ?? SMALL_VOWEL[h] ?? ''
}

/** 一串假名 → 罗马字默读标签。非假名字符原样跳过。 */
export function toRomaji(text: string): string {
  const chars = [...kataToHira(text)]
  let out = ''
  let doubleNext = false
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i]
    const next = chars[i + 1]
    let syllable = ''
    if (ch === 'っ') {
      doubleNext = true
      continue
    }
    if (ch === 'ー') {
      const last = out.at(-1)
      if (last && 'aiueo'.includes(last)) out += last
      continue
    }
    const single = HIRA_BASE[ch] ?? HIRA_VOICED[ch]
    if (single && next && SMALL_Y[next]) {
      const head = single.slice(0, -1)
      const y = SMALL_Y[next]
      syllable = ['sh', 'ch', 'j'].includes(head) ? head + y.slice(1) : head + y
      i += 1
    } else if (single) {
      syllable = single
    } else if (SMALL_Y[ch] || SMALL_VOWEL[ch]) {
      syllable = SMALL_Y[ch] ?? SMALL_VOWEL[ch]
    } else {
      continue
    }
    if (doubleNext) {
      syllable = (syllable.startsWith('ch') ? 't' : syllable[0]) + syllable
      doubleNext = false
    }
    out += syllable
  }
  return out
}

/** 取出一段文字里的全部假名字符（去重前）。 */
export function kanaCharsOf(text: string): string[] {
  return [...text].filter(isKana)
}

/** 只保留汉字骨架：用于判断两句是否「同汉字、只差假名」。 */
export function kanjiSkeleton(text: string): string {
  return [...text].filter((ch) => isKanji(ch) || /[0-9０-９A-Za-z]/.test(ch)).join('')
}
