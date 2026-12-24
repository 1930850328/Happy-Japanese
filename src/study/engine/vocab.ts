import type { VocabCategory, VocabItem } from '../../generated/content/types.ts'
import type { VocabTier } from './types.ts'

/** 各类词的前几批算必学；片假名词单独成层，其余按需查阅。 */
const CORE_BATCHES: Partial<Record<VocabCategory, number>> = {
  hiragana_word: 4,
  kanji_false_friend: 5,
  kana_written_kanji: 3,
}

export function vocabTierOf(item: Pick<VocabItem, 'category' | 'batch_no'>): VocabTier {
  if (item.category === 'katakana_word') return 'katakana_skill'
  return item.batch_no <= (CORE_BATCHES[item.category] ?? 0) ? 'core' : 'on_demand'
}
