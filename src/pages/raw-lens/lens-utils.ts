import { FALSE_FRIENDS, GLUE, KANA_WORDS, TAIL_ATOMS } from './lexicon'
import type { LensSentence, LensToken } from './types'

/** 一个 token 牵涉到的全部 Known Map 键（词干 + 每一片）。 */
export function tokenKeys(token: LensToken): string[] {
  const keys: string[] = []
  if (token.key) keys.push(token.key)
  if (token.stem?.key) keys.push(token.stem.key)
  for (const piece of token.pieces ?? []) if (piece.key) keys.push(piece.key)
  return [...new Set(keys)]
}

export function sentenceKeys(sentence: LensSentence): string[] {
  return [...new Set(sentence.tokens.flatMap(tokenKeys))]
}

/** 裸读率的分母：除标点外的每一块。 */
export function countUnits(sentence: LensSentence): number {
  return sentence.tokens.filter((token) => token.kind !== 'punct').length
}

/**
 * 高危键：被动 / 使役 / 否定反转 / 假朋友。
 * 这些键不吃「没点 = 看懂」，只有「指给我看」答对或手动开关才退潮。
 */
export const GATED_KEYS: ReadonlySet<string> = new Set([
  ...FALSE_FRIENDS.map((entry) => entry.key),
  ...TAIL_ATOMS.filter((atom) => atom.danger).map((atom) => atom.key),
  ...GLUE.filter((entry) => entry.danger).map((entry) => entry.key),
  ...KANA_WORDS.filter((entry) => entry.danger).map((entry) => entry.key),
])

const REFLUX_PRIORITY = ['f:', 'k:', 'c:', 't:', 'w:', 'x:', 'g:']

/** 一次点击里最值得回流的那个键。 */
export function pickRefluxKey(keys: string[], isKnown: (key: string) => boolean): string | undefined {
  const pool = keys.filter((key) => !isKnown(key))
  const from = pool.length > 0 ? pool : keys
  for (const prefix of REFLUX_PRIORITY) {
    const hit = from.find((key) => key.startsWith(prefix))
    if (hit) return hit
  }
  return from[0]
}

export function keyLabel(key: string): string {
  return key.slice(2)
}

/**
 * 尾巴词干在积木上的标签：有大白话用大白话；没有就保留汉字本身
 * （中文母语者自己认得），绝不留空。
 */
export function stemLabel(token: LensToken): string {
  const stem = token.stem
  if (!stem) return ''
  if (token.falseFriend) return token.falseFriend.is
  if (stem.gloss) return stem.gloss
  const kanji = [...stem.text].filter((ch) => /[\u3400-\u9fff々]/.test(ch)).join('')
  return kanji || stem.text
}

/** 积木上的小字只留括号前的核心（「不；没（粗口）」→「不；没」），积木才排得紧。 */
export function brickGloss(gloss: string): string {
  return gloss.split('（')[0].trim() || gloss
}

/** 没写「整句意」的尾巴：把每片的大白话倒着串起来。 */
export function composeTail(token: LensToken): string {
  if (token.whole) return token.whole
  // 只留每片最核心的那个词：「要是…的话」→ 要是，「…完了；糟了」→ 完了。
  const core = (gloss: string) =>
    gloss
      .split(/[；（，]/)[0]
      .split('…')
      .find((part) => part.trim().length > 0) ?? ''
  const pieces = token.pieces ?? []
  const slipped = pieces.some((piece) => piece.key === 'c:ちゃう' || piece.key === 'c:じゃう')
  const parts = pieces
    .filter((piece, index) => {
      // 纯连接用的片不进倒着读：て、ます、名词后面的「する」；「ちゃった」里的 た 已经含在「掉了」里。
      if (piece.key === 'g:て' || piece.key === 'g:ます') return false
      if (index === 0 && piece.key === 'w:する' && piece.gloss === '做') return false
      if (slipped && piece.key === 'g:た') return false
      return true
    })
    .reverse()
    .map((piece) => core(piece.gloss))
  // 词干永远在场：没有释义时用汉字兜底，不会只剩一个「了」。
  parts.push(core(stemLabel(token)) || stemLabel(token))
  return parts.filter(Boolean).join(' · ')
}
