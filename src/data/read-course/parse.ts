import { isAllKana, isKana, isKanji, kanaBaseOf, isKatakana, toRomaji } from './kana'
import { LEXICON } from './lexicon'
import { FORM_INDEX, ITEM_BY_ID } from './syllabus'
import type { Token } from './types'

/**
 * 正文的「分词写法」：小块之间用半角空格隔开。
 *   今日 は 会社 に 行き ません 。
 * - 纯假名小块：自动对应教过的条目（の → 助词「的」）；需要指定时写 から#g.kara2。
 * - 含汉字小块：释义来自词表，或就地写 行き=去。
 * - 标点、数字原样显示，不可点。
 */

const cache = new Map<string, Token[]>()

/** 需要「已解锁」才能出现在正文里的字符：假名 + 长音符。 */
export function needsUnlock(ch: string): boolean {
  return isKana(ch) || ch === 'ー'
}

/** 片假名的浊音、小字跟随原字解锁；平假名必须逐字解锁。 */
export function isCharUnlocked(ch: string, unlocked: Set<string>): boolean {
  if (unlocked.has(ch)) return true
  if (isKatakana(ch)) {
    const base = kanaBaseOf(ch)
    return base !== ch && unlocked.has(base)
  }
  return false
}

export function isPlainChunk(text: string): boolean {
  return ![...text].some((ch) => isKana(ch) || isKanji(ch) || ch === 'ー')
}

export function parseJa(dsl: string): Token[] {
  const hit = cache.get(dsl)
  if (hit) return hit
  const tokens: Token[] = dsl
    .split(' ')
    .filter(Boolean)
    .map((chunk) => {
      const [surfacePart, idsPart] = chunk.split('#')
      const eq = surfacePart.indexOf('=')
      const s = eq >= 0 ? surfacePart.slice(0, eq) : surfacePart
      const inlineGloss = eq >= 0 ? surfacePart.slice(eq + 1) : undefined
      if (isPlainChunk(s)) return { s, items: [], plain: true }
      let items = idsPart ? idsPart.split(',').filter(Boolean) : []
      if (!idsPart && FORM_INDEX[s]) items = [FORM_INDEX[s]]
      const first = items[0] ? ITEM_BY_ID[items[0]] : undefined
      const gloss = inlineGloss ?? LEXICON[s] ?? first?.gloss
      const romaji = isAllKana(s) ? (first && first.forms.length === 1 && first.forms[0] === s && first.romaji) || toRomaji(s) : undefined
      return { s, gloss, items, romaji, plain: false }
    })
  cache.set(dsl, tokens)
  return tokens
}

/** 去掉分词标记后的原文。 */
export function jaText(dsl: string): string {
  return parseJa(dsl)
    .map((token) => token.s)
    .join('')
}
