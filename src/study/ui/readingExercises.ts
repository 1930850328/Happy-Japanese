import { contentRepo, createRng, defaultRegistry, type ReadingGuidedExercise, type ReadingSpotCheckExercise } from '../engine/index.ts'

export interface ReaderPassage {
  guided: ReadingGuidedExercise
  check: ReadingSpotCheckExercise
}

/** 阅读器不走课程方案：任何方案下都能打开任意一篇。 */
export function buildReaderPassage(passageId: string): ReaderPassage | null {
  // 毕业考的 5 篇不能提前看。
  if (!contentRepo.moduleIds.reading.includes(passageId)) return null
  const build = (id: string) =>
    defaultRegistry.get(id)?.generate({
      repo: contentRepo, rng: createRng(passageId), targetId: passageId, stage: 1, maxKanaOrder: 22, allowLocked: true, used: new Set(),
    })
  const guided = build('reading_guided')
  const check = build('reading_spot_check')
  return guided?.kind === 'reading_guided' && check?.kind === 'reading_spot_check' ? { guided, check } : null
}
