import type { VocabCategory, VocabItem } from '../../../generated/content/types.ts'
import { romajiLabel } from '../contentRepo.ts'
import { findWordInExample, kanaUnits } from '../text.ts'
import type { ExerciseGenerator, GeneratorContext, VocabExerciseFields } from '../types.ts'
import { baseOf, buildOptions } from './shared.ts'

const TRAP_PREFIX = '中文直觉误解：'

/** 把「老师；医生的敬称」拆成单个义项，用来避免两个选项其实都对。 */
const senses = (meaning: string) =>
  meaning.replace(/（[^）]*）/g, '').split(/[；;、，,／/]/).map((part) => part.trim()).filter(Boolean)

const overlaps = (a: string, b: string) => senses(a).some((x) => senses(b).some((y) => x === y || (Math.min(x.length, y.length) >= 2 && (x.includes(y) || y.includes(x)))))

/** 干扰项取同类、批次最近的词。 */
function wrongMeanings(ctx: GeneratorContext, item: VocabItem, avoid: readonly string[], count: number): string[] {
  const pool = ctx.rng
    .shuffle(ctx.repo.vocabByCategory.get(item.category) ?? [])
    .sort((a, b) => Math.abs(a.batch_no - item.batch_no) - Math.abs(b.batch_no - item.batch_no))
  const taken = [...avoid]
  const picked: string[] = []
  for (const other of pool) {
    if (picked.length === count) break
    if (other.id === item.id || taken.some((meaning) => overlaps(meaning, other.meaning_zh))) continue
    taken.push(other.meaning_zh)
    picked.push(other.meaning_zh)
  }
  return picked
}

function vocabFields(ctx: GeneratorContext, item: VocabItem, trap: string | null): (VocabExerciseFields & { trapId: string }) | null {
  const highlight = findWordInExample(item.example_ja, item.surface)
  if (!highlight) return null
  const known = trap ? [item.meaning_zh, trap] : [item.meaning_zh]
  const wrong = wrongMeanings(ctx, item, known, trap ? 2 : 3)
  const { options, answerId, idOf } = buildOptions(ctx.rng, item.meaning_zh, trap ? [trap, ...wrong] : wrong)
  if (options.length !== 4) return null
  return {
    vocabId: item.id,
    category: item.category,
    surface: item.surface,
    exampleJa: item.example_ja,
    highlight,
    options,
    answerId,
    trapId: trap ? idOf(trap) : '',
    reveal: { readingKana: item.reading_kana, romaji: item.romaji, meaningZh: item.meaning_zh, exampleZh: item.example_zh },
  }
}

function targetOf(ctx: GeneratorContext, kind: string, categories: readonly VocabCategory[]): VocabItem | null {
  const item = ctx.repo.vocabById.get(ctx.targetId)
  return item && categories.includes(item.category) && !ctx.used.has(`${kind}:${item.id}`) ? item : null
}

/**
 * 词汇每类词只有一种题型，所以它们同时担任硬证据：
 * 前两次答对只算「眼熟」，隔开之后再无提示答对才算掌握（见 LadderRule）。
 */
const recallMeta = {
  id: 'vocab_hiragana_recall', module: 'vocab', kind: 'vocab_hiragana_recall', labelZh: '句子里认词', stageLabelZh: '回想词义',
  minStage: 0, maxStage: 4, isHardEvidence: true,
} as const

export const vocabHiraganaRecall: ExerciseGenerator = {
  ...recallMeta,
  generate(ctx) {
    const item = targetOf(ctx, recallMeta.kind, ['hiragana_word', 'kana_written_kanji'])
    const fields = item && vocabFields(ctx, item, null)
    if (!item || !fields) return null
    const { trapId: _unused, ...rest } = fields
    void _unused
    return {
      ...baseOf(recallMeta, ctx, { promptZh: '高亮的词是什么意思？', contentKey: item.id }),
      module: 'vocab', kind: 'vocab_hiragana_recall', ...rest,
      revealKanji: item.category === 'kana_written_kanji' ? item.clue_zh : '',
    }
  },
}

const decodeMeta = {
  id: 'vocab_katakana_decode', module: 'vocab', kind: 'vocab_katakana_decode', labelZh: '拼出外来语', stageLabelZh: '听音猜词',
  minStage: 0, maxStage: 4, isHardEvidence: true,
} as const

export const vocabKatakanaDecode: ExerciseGenerator = {
  ...decodeMeta,
  generate(ctx) {
    const item = targetOf(ctx, decodeMeta.kind, ['katakana_word'])
    const fields = item && vocabFields(ctx, item, null)
    if (!item || !fields) return null
    const { trapId: _unused, ...rest } = fields
    void _unused
    return {
      ...baseOf(decodeMeta, ctx, { promptZh: '念出来像哪个词？', contentKey: item.id }),
      module: 'vocab', kind: 'vocab_katakana_decode', ...rest,
      soundHint: kanaUnits(item.surface).map((unit) => {
        const kana = ctx.repo.kanaByChar.get(unit.text)
        return { unit: unit.text, romajiLabel: kana ? romajiLabel(kana) : '' }
      }),
      revealOrigin: item.clue_zh,
    }
  },
}

const falseFriendMeta = {
  id: 'vocab_false_friend_trap', module: 'vocab', kind: 'vocab_false_friend_trap', labelZh: '汉字假朋友', stageLabelZh: '反转',
  minStage: 0, maxStage: 4, isHardEvidence: true,
} as const

export const vocabFalseFriendTrap: ExerciseGenerator = {
  ...falseFriendMeta,
  generate(ctx) {
    const item = targetOf(ctx, falseFriendMeta.kind, ['kanji_false_friend'])
    if (!item) return null
    const trap = item.clue_zh.replace(TRAP_PREFIX, '')
    const fields = vocabFields(ctx, item, trap)
    if (!fields) return null
    return {
      ...baseOf(falseFriendMeta, ctx, { promptZh: '在日文里，它是什么意思？', contentKey: item.id }),
      module: 'vocab', kind: 'vocab_false_friend_trap', ...fields,
      flipCard: { surface: item.surface, chineseIntuitionZh: trap, realMeaningZh: item.meaning_zh },
    }
  },
}

export const vocabGenerators: ExerciseGenerator[] = [vocabHiraganaRecall, vocabKatakanaDecode, vocabFalseFriendTrap]
