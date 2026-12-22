import { contentRepo, type ContentRepo } from './contentRepo.ts'
import { DEFAULT_PRESET_ID, defaultRegistry, getPreset, type GeneratorRegistry } from './registry.ts'
import type {
  CourseDesignPreset,
  Exercise,
  ExerciseResult,
  ItemProgress,
  LadderStage,
  MasteryLevel,
  StudyModule,
  UserProgressState,
} from './types.ts'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
export const LAST_KANA_ORDER = 22

export const LEVELS: readonly MasteryLevel[] = ['unseen', 'learning', 'familiar', 'mastered']
export const levelRank = (level: MasteryLevel) => LEVELS.indexOf(level)

export function createInitialProgress(now: number, presetId = DEFAULT_PRESET_ID): UserProgressState {
  return {
    version: 1,
    items: {},
    completedSessions: 0,
    totalStudySeconds: 0,
    unlockedKanaGroupOrder: 1,
    activePresetId: presetId,
    updatedAt: now,
  }
}

export function createItemProgress(id: string, module: StudyModule): ItemProgress {
  return {
    id, module, level: 'unseen', seenCount: 0, correctCount: 0, wrongCount: 0, streak: 0,
    avgRtMs: null, hintCount: 0, lastSeenAt: null, nextDueAt: null, hardEvidencePassed: false,
  }
}

export const levelOf = (progress: UserProgressState, id: string): MasteryLevel => progress.items[id]?.level ?? 'unseen'

export function stageOf(item: ItemProgress | undefined): LadderStage {
  switch (item?.level) {
    case 'learning': return item.streak >= 1 ? 2 : 1
    case 'familiar': return 3
    case 'mastered': return 4
    default: return 0
  }
}

export const isDue = (item: ItemProgress | undefined, now: number) =>
  item !== undefined && item.level !== 'unseen' && item.nextDueAt !== null && item.nextDueAt <= now

/** 已经整组见过的假名组数：决定推荐模式能用哪些句子和词。 */
export function learnedKanaOrder(progress: UserProgressState, repo: ContentRepo = contentRepo): number {
  const current = repo.kana.groups.find((group) => group.order_no === progress.unlockedKanaGroupOrder)
  const seenAll = (repo.coreKanaByGroup.get(current?.id ?? '') ?? []).every((item) => levelOf(progress, item.id) !== 'unseen')
  return seenAll ? progress.unlockedKanaGroupOrder : progress.unlockedKanaGroupOrder - 1
}

/**
 * 下一次间隔（天）。上次的间隔直接由 nextDueAt - lastSeenAt 得出，不另存字段。
 * 没到期就反复刷同一题，间隔保持不变，避免一天之内冲到 30 天。
 */
function nextIntervalDays(item: ItemProgress, now: number, steps: readonly number[]): number {
  const last = item.lastSeenAt !== null && item.nextDueAt !== null ? (item.nextDueAt - item.lastSeenAt) / DAY : 0
  if (last < steps[0]) return steps[0]
  const held = steps.filter((step) => step <= last).at(-1) ?? steps[0]
  return isDue(item, now) ? (steps.find((step) => step > last) ?? steps[steps.length - 1]) : held
}

interface Answer {
  correct: boolean
  rtMs: number | null
  hintUsed: boolean
  isHardEvidence: boolean
  isExposure: boolean
  now: number
}

function updateItem(item: ItemProgress, answer: Answer, preset: CourseDesignPreset): ItemProgress {
  const { now } = answer
  const seen = { ...item, seenCount: item.seenCount + 1, hintCount: item.hintCount + (answer.hintUsed ? 1 : 0) }
  const retryAt = now + preset.retryAfterMinutes * MINUTE

  if (answer.isExposure)
    // 重看讲解卡不算复习，不动已有的到期时间。
    return item.level === 'unseen' ? { ...seen, level: 'learning', lastSeenAt: now, nextDueAt: retryAt } : seen

  const avgRtMs = answer.rtMs === null ? item.avgRtMs : Math.round(item.avgRtMs === null ? answer.rtMs : item.avgRtMs * 0.7 + answer.rtMs * 0.3)

  if (!answer.correct)
    return {
      ...seen,
      level: item.level === 'mastered' ? 'familiar' : 'learning',
      wrongCount: item.wrongCount + 1,
      streak: 0,
      avgRtMs,
      lastSeenAt: now,
      nextDueAt: retryAt,
      hardEvidencePassed: false,
    }

  const correctCount = item.correctCount + 1
  if (answer.hintUsed)
    // 靠提示答对：不升级、不加连胜，明天再看一次。
    return {
      ...seen,
      level: item.level === 'unseen' ? 'learning' : item.level,
      correctCount,
      avgRtMs,
      lastSeenAt: now,
      nextDueAt: now + preset.intervalDays[0] * DAY,
    }

  const streak = item.streak + 1
  const rule = preset.ladder[item.module]
  let level = item.level
  // 一次最多升一级，所以 mastered 之前必然先稳定在 familiar。
  if (level === 'unseen') level = 'learning'
  else if (level === 'learning' && streak >= rule.familiarStreak) level = 'familiar'
  else if (level === 'familiar' && answer.isHardEvidence && streak >= rule.masteredStreak) level = 'mastered'
  return {
    ...seen,
    level,
    correctCount,
    streak,
    avgRtMs,
    lastSeenAt: now,
    nextDueAt: now + nextIntervalDays(item, now, preset.intervalDays) * DAY,
    hardEvidencePassed: item.hardEvidencePassed || answer.isHardEvidence,
  }
}

function unlockGroups(progress: UserProgressState, preset: CourseDesignPreset, repo: ContentRepo): number {
  let order = progress.unlockedKanaGroupOrder
  while (order < LAST_KANA_ORDER) {
    const group = repo.kana.groups.find((entry) => entry.order_no === order)
    const kana = repo.coreKanaByGroup.get(group?.id ?? '') ?? []
    const steady = kana.filter((item) => levelRank(levelOf(progress, item.id)) >= 2).length
    if (steady < kana.length * preset.unlockNextGroupRatio) break
    order += 1
  }
  return order
}

/** 纯函数：不修改传入的 progress。是否硬证据以注册表为准，不信任调用方。 */
export function applyExerciseResult(
  progress: UserProgressState,
  result: ExerciseResult,
  deps: { registry?: GeneratorRegistry; repo?: ContentRepo; preset?: CourseDesignPreset } = {},
): UserProgressState {
  const { registry = defaultRegistry, repo = contentRepo, preset = getPreset(progress.activePresetId) } = deps
  const generator = registry.get(result.generatorId)
  const items = { ...progress.items }
  for (const { itemId, correct, rtMs } of result.items) {
    if (repo.moduleById.get(itemId) !== result.module) continue
    items[itemId] = updateItem(
      items[itemId] ?? createItemProgress(itemId, result.module),
      {
        correct,
        rtMs,
        hintUsed: result.hintUsed,
        isHardEvidence: generator?.isHardEvidence ?? false,
        isExposure: generator?.isExposure ?? false,
        now: result.answeredAt,
      },
      preset,
    )
  }
  const next = { ...progress, items, updatedAt: result.answeredAt }
  return { ...next, unlockedKanaGroupOrder: unlockGroups(next, preset, repo) }
}

/** 把一次作答换算成逐项结果。连读冲刺的反应时折算成每个字的用时。 */
export function toExerciseResult(
  exercise: Exercise,
  answer: { correct: boolean; answeredAt: number; rtMs?: number; hintUsed?: boolean; wrongItemIds?: readonly string[] },
): ExerciseResult {
  const isSprint = exercise.kind === 'kana_word_sprint'
  const rtMs = answer.rtMs === undefined ? null : isSprint ? Math.round(answer.rtMs / exercise.charCount) : answer.rtMs
  return {
    exerciseId: exercise.id,
    generatorId: exercise.generatorId,
    module: exercise.module,
    hintUsed: answer.hintUsed ?? false,
    answeredAt: answer.answeredAt,
    items: exercise.itemIds.map((itemId) => ({
      itemId,
      correct: answer.correct || (answer.wrongItemIds !== undefined && !answer.wrongItemIds.includes(itemId)),
      rtMs,
    })),
  }
}

/** 点证据判定：可点的目标片段全部选中，且没有多选。 */
export function judgeEvidence(
  exercise: { segments: readonly { index: number; clickable: boolean }[]; targetSegmentIndexes: readonly number[] },
  selected: readonly number[],
): boolean {
  const needed = exercise.targetSegmentIndexes.filter((index) => exercise.segments[index].clickable)
  const chosen = new Set(selected)
  return chosen.size === needed.length && needed.every((index) => chosen.has(index))
}

export function completeSession(progress: UserProgressState, input: { seconds: number; now: number }): UserProgressState {
  return {
    ...progress,
    completedSessions: progress.completedSessions + 1,
    totalStudySeconds: progress.totalStudySeconds + Math.max(0, Math.round(input.seconds)),
    updatedAt: input.now,
  }
}
