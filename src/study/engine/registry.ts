import { kanaGenerators } from './generators/kanaGenerators.ts'
import { readingGenerators } from './generators/readingGenerators.ts'
import { skeletonGenerators } from './generators/skeletonGenerators.ts'
import { vocabGenerators } from './generators/vocabGenerators.ts'
import type { CourseDesignPreset, ExerciseGenerator, StudyModule } from './types.ts'

export interface GeneratorRegistry {
  all: readonly ExerciseGenerator[]
  get(id: string): ExerciseGenerator | undefined
  byModule(module: StudyModule): ExerciseGenerator[]
  /** 按方案的顺序取出某模块启用的生成器，并套用方案对阶段的改写。没注册的 id 直接跳过。 */
  forPreset(preset: CourseDesignPreset, module: StudyModule): ExerciseGenerator[]
}

export function createRegistry(generators: readonly ExerciseGenerator[]): GeneratorRegistry {
  const byId = new Map<string, ExerciseGenerator>()
  for (const generator of generators) {
    if (byId.has(generator.id)) throw new Error(`题型 id 重复：${generator.id}`)
    byId.set(generator.id, generator)
  }
  return {
    all: generators,
    get: (id) => byId.get(id),
    byModule: (module) => generators.filter((generator) => generator.module === module),
    forPreset: (preset, module) =>
      preset.sequences[module].flatMap((id) => {
        const generator = byId.get(id)
        return generator && generator.module === module ? [{ ...generator, ...preset.stageOverrides[id] }] : []
      }),
  }
}

/** 新增题型：写一个 generator，加进这里，再把 id 写进想启用它的方案。 */
export const defaultRegistry = createRegistry([
  ...kanaGenerators,
  ...skeletonGenerators,
  ...vocabGenerators,
  ...readingGenerators,
])

const ids = (generators: readonly ExerciseGenerator[]) => generators.map((generator) => generator.id)

export const DEFAULT_PRESET_ID = 'balanced_ladder'

export const PRESETS: readonly CourseDesignPreset[] = [
  {
    id: 'balanced_ladder',
    nameZh: '标准阶梯（推荐）',
    descriptionZh: '先认识，再辨认，最后自己回想。零基础从这里开始。',
    sequences: {
      kana: ids(kanaGenerators),
      skeleton: ids(skeletonGenerators),
      vocab: ids(vocabGenerators),
      reading: ids(readingGenerators),
    },
    stageOverrides: {},
    sessionSize: 10,
    review: { maxRatio: 0.3, maxCount: 5 },
    slots: { kana: 4, skeleton: 3, vocab: 2, reading: 2 },
    maxNewItems: { kana: 4, skeleton: 3, vocab: 10, reading: 5 },
    ladder: {
      kana: { familiarStreak: 2, masteredStreak: 3 },
      skeleton: { familiarStreak: 2, masteredStreak: 3 },
      vocab: { familiarStreak: 2, masteredStreak: 3 },
      reading: { familiarStreak: 1, masteredStreak: 2 },
    },
    unlockNextGroupRatio: 0.8,
    intervalDays: [1, 3, 7, 15, 30],
    retryAfterMinutes: 10,
  },
  {
    id: 'sprint_challenge',
    nameZh: '速刷检验版',
    descriptionZh: '跳过讲解卡，直接做题。适合学过一点、想快速查漏的人。',
    sequences: {
      kana: ['kana_choice', 'kana_confusable_duel', 'kana_romaji_input', 'kana_word_sprint'],
      skeleton: ['skeleton_trap_judge', 'skeleton_evidence'],
      vocab: ids(vocabGenerators),
      reading: ['reading_spot_check'],
    },
    stageOverrides: {
      kana_choice: { minStage: 0, maxStage: 0 },
      kana_confusable_duel: { minStage: 1, maxStage: 4 },
      kana_romaji_input: { minStage: 1, maxStage: 4 },
      kana_word_sprint: { minStage: 2, maxStage: 4 },
      skeleton_trap_judge: { minStage: 0, maxStage: 2 },
      skeleton_evidence: { minStage: 0, maxStage: 4 },
      reading_spot_check: { minStage: 0, maxStage: 4 },
    },
    sessionSize: 12,
    review: { maxRatio: 0.3, maxCount: 5 },
    slots: { kana: 5, skeleton: 3, vocab: 3, reading: 1 },
    maxNewItems: { kana: 8, skeleton: 6, vocab: 12, reading: 6 },
    ladder: {
      kana: { familiarStreak: 2, masteredStreak: 2 },
      skeleton: { familiarStreak: 1, masteredStreak: 2 },
      vocab: { familiarStreak: 1, masteredStreak: 2 },
      reading: { familiarStreak: 1, masteredStreak: 1 },
    },
    unlockNextGroupRatio: 0.6,
    intervalDays: [1, 3, 7, 15, 30],
    retryAfterMinutes: 10,
  },
]

/** 找不到（比如方案已下架）时退回推荐方案。 */
export function getPreset(id: string): CourseDesignPreset {
  return PRESETS.find((preset) => preset.id === id) ?? PRESETS[0]
}
