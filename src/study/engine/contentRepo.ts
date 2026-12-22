import kanaJson from '../../generated/content/kana.json' with { type: 'json' }
import metaJson from '../../generated/content/meta.json' with { type: 'json' }
import readingJson from '../../generated/content/reading.json' with { type: 'json' }
import skeletonJson from '../../generated/content/skeleton.json' with { type: 'json' }
import vocabJson from '../../generated/content/vocab.json' with { type: 'json' }
import type {
  ContentMeta,
  KanaContent,
  KanaItem,
  ReadingContent,
  SkeletonContent,
  VocabContent,
} from '../../generated/content/types.ts'
import { createSegmenter } from './text.ts'
import type { StudyModule } from './types.ts'

export interface ContentBundle {
  kana: KanaContent
  skeleton: SkeletonContent
  vocab: VocabContent
  reading: ReadingContent
  meta: ContentMeta
}

function groupBy<T, K>(items: readonly T[], keyOf: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>()
  for (const item of items) {
    const key = keyOf(item)
    const bucket = map.get(key)
    if (bucket) bucket.push(item)
    else map.set(key, [item])
  }
  return map
}

const byId = <T extends { id: string }>(items: readonly T[]) => new Map(items.map((item) => [item.id, item]))

/** 纯内容 → 只读索引。换一份内容（或测试用的小样本）只需传入另一个 bundle。 */
export function createContentRepo(bundle: ContentBundle) {
  const { kana, skeleton, vocab, reading } = bundle
  const kanaByChar = new Map(kana.kana.map((item) => [item.char, item]))
  const groupById = byId(kana.groups)
  const confusablesByChar = new Map<string, KanaContent['confusables']>()
  for (const entry of kana.confusables)
    for (const member of entry.members) confusablesByChar.set(member, [...(confusablesByChar.get(member) ?? []), entry])

  const lexicon = new Set(
    [...kana.words.map((word) => word.surface), ...vocab.items.map((item) => item.surface)].filter((word) => /^[ぁ-ゖ]{2,}$/.test(word)),
  )
  const coreKana = kana.kana.filter((item) => item.tier === 'core')
  const moduleIds: Record<StudyModule, string[]> = {
    kana: coreKana.map((item) => item.id),
    skeleton: skeleton.points.map((point) => point.id),
    vocab: vocab.items.map((item) => item.id),
    reading: reading.passages.map((passage) => passage.id),
  }
  const moduleById = new Map<string, StudyModule>()
  for (const module of ['kana', 'skeleton', 'vocab', 'reading'] as const) for (const id of moduleIds[module]) moduleById.set(id, module)

  return {
    ...bundle,
    groupById,
    kanaById: byId(kana.kana),
    kanaByChar,
    kanaByGroup: groupBy(kana.kana, (item) => item.group_id),
    /** 只含主线必修；极低频假名不出题、不计进度。 */
    coreKanaByGroup: groupBy(coreKana, (item) => item.group_id),
    kanaByScript: groupBy(kana.kana, (item) => item.script),
    wordById: byId(kana.words),
    wordsByGroup: groupBy(kana.words, (word) => word.group_id),
    confusableById: byId(kana.confusables),
    confusablesByChar,
    rulesByGroup: groupBy(kana.rules, (rule) => rule.unlock_group_id),
    /** 所有已知词形，用来排除「填进去也成词」的干扰项。 */
    surfaces: new Set([...kana.words.map((word) => word.surface), ...vocab.items.map((item) => item.surface)]),

    pointById: byId(skeleton.points),
    pointsByGroup: groupBy(skeleton.points, (point) => point.group_no),
    sentenceById: byId(skeleton.sentences),
    sentencesByPoint: groupBy(skeleton.sentences, (sentence) => sentence.skeleton_id),

    vocabById: byId(vocab.items),
    vocabByBatch: groupBy(vocab.items, (item) => item.batch_no),
    vocabByCategory: groupBy(vocab.items, (item) => item.category),

    passageById: byId(reading.passages),
    passagesByLevel: groupBy(reading.passages, (passage) => passage.level),
    passagesByGenre: groupBy(reading.passages, (passage) => passage.genre),
    sourceById: byId(reading.sources),

    /** 每个模块计入进度的全部学习项，按教学顺序。 */
    moduleIds,
    moduleById,
    groupOrder: (groupId: string) => groupById.get(groupId)?.order_no ?? Number.POSITIVE_INFINITY,
    segmenter: createSegmenter(lexicon),
  }
}

export type ContentRepo = ReturnType<typeof createContentRepo>

/** ー 和 っ 不能单独朗读，用大白话说明。 */
export function romajiLabel(item: KanaItem): string {
  if (item.category === 'chouon') return '前一个音拉长'
  if (item.category === 'sokuon') return '不发音，停一拍'
  return item.romaji
}

export const contentRepo: ContentRepo = createContentRepo({
  kana: kanaJson as unknown as KanaContent,
  skeleton: skeletonJson as unknown as SkeletonContent,
  vocab: vocabJson as unknown as VocabContent,
  reading: readingJson as unknown as ReadingContent,
  meta: metaJson as unknown as ContentMeta,
})
