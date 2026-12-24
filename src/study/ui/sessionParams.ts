import { CATEGORIES, TIERS } from './labels.ts'
import { contentRepo, defaultRegistry, EXAM_IDS, type ExerciseKind, type SessionOptions, type StudyModule } from '../engine/index.ts'
import type { ReadingLevel } from '../../generated/content/types.ts'

/** 全站唯一拼会话地址的地方，和 parseSessionParams 成对。 */
export function sessionUrl(mode: SessionOptions['mode'], params: Record<string, string | number | undefined> = {}): string {
  const query = new URLSearchParams({ mode })
  for (const [key, value] of Object.entries(params)) if (value !== undefined) query.set(key, String(value))
  return `/study/session?${query}`
}

/** 地址参数 → 引擎参数。任何看不懂的值都返回 null，由页面给出回到地图的出口。 */
export function parseSessionParams(query: URLSearchParams, now: number): SessionOptions | null {
  const int = (key: string) => {
    const raw = query.get(key)
    return raw === null ? undefined : /^\d{1,3}$/.test(raw) ? Number(raw) : Number.NaN
  }
  const kindOf = (module: StudyModule): ExerciseKind | undefined | null => {
    const raw = query.get('kind')
    if (raw === null) return undefined
    return defaultRegistry.byModule(module).find((generator) => generator.kind === raw)?.kind ?? null
  }
  switch (query.get('mode') ?? 'recommended') {
    case 'recommended':
      return { mode: 'recommended', now }
    case 'mixed_showcase':
      return { mode: 'mixed_showcase', now }
    case 'baseline':
      return { mode: 'baseline', now }
    case 'exam':
    case 'weakness_drill': {
      const examId = EXAM_IDS.find((id) => id === query.get('examId'))
      return examId ? { mode: query.get('mode') === 'exam' ? 'exam' : 'weakness_drill', examId, now } : null
    }
    case 'kana_group': {
      const groupId = query.get('groupId') ?? ''
      const kind = kindOf('kana')
      return contentRepo.groupById.has(groupId) && kind !== null ? { mode: 'kana_group', groupId, exerciseKind: kind, now } : null
    }
    case 'skeleton_group': {
      const groupNo = int('groupNo') ?? Number.NaN
      const kind = kindOf('skeleton')
      return contentRepo.pointsByGroup.has(groupNo) && kind !== null ? { mode: 'skeleton_group', groupNo, exerciseKind: kind, now } : null
    }
    case 'vocab_batch': {
      const batchNo = int('batchNo')
      const raw = query.get('category')
      const category = CATEGORIES.find((item) => item === raw)
      if ((batchNo !== undefined && !contentRepo.vocabByBatch.has(batchNo)) || (raw !== null && !category)) return null
      const tier = TIERS.find((item) => item === query.get('tier'))
      if (query.has('tier') && !tier) return null
      return { mode: 'vocab_batch', batchNo, category, tier, now }
    }
    case 'reading_level': {
      const passageId = query.get('passageId') ?? undefined
      const level = int('level') as ReadingLevel | undefined
      if (passageId !== undefined) return contentRepo.moduleIds.reading.includes(passageId) ? { mode: 'reading_level', passageId, now } : null
      return level === undefined || contentRepo.passagesByLevel.has(level) ? { mode: 'reading_level', level, now } : null
    }
    default:
      return null
  }
}
