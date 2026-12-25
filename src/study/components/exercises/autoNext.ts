import { createContext } from 'react'

import type { Exercise } from '../../engine/index.ts'

const KANA_MS = 800
const WORD_MS = 1200

/** 答对后停多久自动翻页。没列出的（整句、短文、连读成绩）有讲解要看，等用户自己点。 */
export const AUTO_NEXT_MS: Partial<Record<Exercise['kind'], number>> = {
  kana_choice: KANA_MS,
  kana_font_hunt: KANA_MS,
  kana_confusable_duel: KANA_MS,
  kana_romaji_input: KANA_MS,
  kana_word_fill: WORD_MS,
  kana_word_read: WORD_MS,
  vocab_hiragana_recall: WORD_MS,
  vocab_katakana_decode: WORD_MS,
  vocab_false_friend_trap: WORD_MS,
}

export interface AutoNext {
  /** null：不自动翻。 */
  delay: number | null
  /** 时间到了，翻到下一题。 */
  go(): void
  /** 用户还想多看一会儿：停住，改成自己点。 */
  hold(): void
}

export const AutoNextContext = createContext<AutoNext>({ delay: null, go: () => undefined, hold: () => undefined })
