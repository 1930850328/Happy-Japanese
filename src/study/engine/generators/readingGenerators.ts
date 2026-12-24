import type { ExerciseGenerator } from '../types.ts'
import { baseOf } from './shared.ts'

const guidedMeta = {
  id: 'reading_guided', module: 'reading', kind: 'reading_guided', labelZh: '读一篇真日文', stageLabelZh: '有求助',
  minStage: 0, maxStage: 1, isHardEvidence: false, isExposure: true,
} as const

export const readingGuided: ExerciseGenerator = {
  ...guidedMeta,
  generate(ctx) {
    const { repo } = ctx
    const passage = repo.passageById.get(ctx.targetId)
    if (!passage || ctx.used.has(`reading_guided:${passage.id}`)) return null
    const restored = passage.restored_ja === '' ? [] : passage.restored_ja.split('／')
    const translated = passage.zh.split('／')
    const lines = passage.ja.split('／').map((ja, index) => {
      const folds = passage.modifier_fold_target
        .flatMap(({ phrase, head }) => {
          const start = ja.indexOf(phrase)
          const end = start + phrase.length
          return start < 0 ? [] : [{ start, headStart: end - head.length, end, phrase, head }]
        })
        .sort((a, b) => a.start - b.start)
      return {
        ja,
        restoredJa: restored[index] ?? '',
        zh: translated[index] ?? '',
        segments: repo.segmenter.split(ja, folds.flatMap((fold) => [fold.start, fold.headStart, fold.end])),
        folds,
      }
    })
    const hasFold = lines.some((line) => line.folds.length > 0)
    const source = repo.sourceById.get(passage.source_tag)
    return {
      ...baseOf(guidedMeta, ctx, { promptZh: '先自己读，卡住了再求助', contentKey: passage.id }),
      module: 'reading', kind: 'reading_guided',
      passageId: passage.id,
      titleZh: passage.title_zh,
      level: passage.level,
      genre: passage.genre,
      lines,
      hasRestored: Boolean(passage.restored_ja.trim()),
      hints: [
        { level: 1, kind: 'structure', labelZh: hasFold ? '收起长修饰，只看主干' : '帮我断句', available: true },
        { level: 2, kind: 'restored', labelZh: '口语还原成完整说法', available: restored.length > 0 },
        { level: 3, kind: 'translation', labelZh: '看中文意思', available: true },
      ],
      sourceName: source?.name ?? '',
      sourceUrl: source?.url ?? '',
    }
  },
}

const spotMeta = {
  id: 'reading_spot_check', module: 'reading', kind: 'reading_spot_check', labelZh: '读懂了吗', stageLabelZh: '无提示',
  minStage: 1, maxStage: 4, isHardEvidence: true,
} as const

export const readingSpotCheck: ExerciseGenerator = {
  ...spotMeta,
  generate(ctx) {
    const passage = ctx.repo.passageById.get(ctx.targetId)
    const evidence = passage && ctx.repo.segmenter.splitEvidence(passage.ja, passage.check_evidence_span)
    if (!passage || !evidence || ctx.used.has(`reading_spot_check:${passage.id}`)) return null
    return {
      ...baseOf(spotMeta, ctx, { promptZh: '在原文里点出答案的依据', contentKey: passage.id }),
      module: 'reading', kind: 'reading_spot_check',
      passageId: passage.id,
      titleZh: passage.title_zh,
      ja: passage.ja,
      questionZh: passage.check_question_zh,
      answerZh: passage.check_answer_zh,
      zh: passage.zh,
      ...evidence,
    }
  },
}

export const readingGenerators: ExerciseGenerator[] = [readingGuided, readingSpotCheck]
