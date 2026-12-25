import type { KanaItem } from '../../generated/content/types.ts'
import { contentRepo, isTaughtKana, type ContentRepo } from './contentRepo.ts'
import { curriculumOf, isDeferredKana, LAST_HIRAGANA_ORDER, LAST_KANA_ORDER, STATIONS, type Lesson } from './curriculum.ts'
import { dayKey, daySpan, daysBetween, startOfDay } from './days.ts'
import { DEFAULT_PRESET_ID, defaultRegistry, getPreset, type GeneratorRegistry } from './registry.ts'
import type {
  BaselineAnswer,
  CourseDesignPreset,
  Exercise,
  ExamId,
  ExerciseResult,
  ItemProgress,
  LadderStage,
  MasteryLevel,
  SessionPlan,
  StudyModule,
  UserProgressState,
} from './types.ts'
import { vocabTierOf } from './vocab.ts'

const MINUTE = 60_000
/** 隔天还认得、稳了，分别要在几个不同自然日无提示答对。 */
export const NEXT_DAY_DAYS = 2
export const SOLID_DAYS = 3
/** 稳了还要求：第一次和最近一次答对至少隔两周。 */
export const SOLID_SPAN_DAYS = 14
const MAX_DAYS_KEPT = 30
/** 同一天学到第几课起，提醒一句可以歇歇。 */
const REST_TIP_FROM = 2

export const LEVELS: readonly MasteryLevel[] = ['unseen', 'seen_today', 'next_day', 'solid']
export const levelRank = (level: MasteryLevel) => LEVELS.indexOf(level)

export function createInitialProgress(now: number, presetId = DEFAULT_PRESET_ID): UserProgressState {
  return {
    version: 2,
    items: {},
    completedSessions: 0,
    totalStudySeconds: 0,
    todayDate: '',
    todaySessionsCount: 0,
    lastSessionAt: null,
    newLessonsSinceReview: 0,
    priorityWarmupIds: [],
    exams: {},
    baselineAnswers: { before: [], after: [] },
    unlockedKanaGroupOrder: 1,
    activePresetId: presetId,
    updatedAt: now,
  }
}

export function createItemProgress(id: string, module: StudyModule): ItemProgress {
  return {
    id, module, level: 'unseen', distinctDays: [], seenCount: 0, correctCount: 0, wrongCount: 0, streak: 0,
    avgRtMs: null, hintCount: 0, lastSeenAt: null, nextDueAt: null, hardEvidencePassed: false,
  }
}

export const levelOf = (progress: UserProgressState, id: string): MasteryLevel => progress.items[id]?.level ?? 'unseen'

/** 见过（看过讲解或答过题），不代表认得。 */
export const hasMet = (progress: UserProgressState, id: string) => (progress.items[id]?.seenCount ?? 0) > 0

export function stageOf(item: ItemProgress | undefined): LadderStage {
  if (!item || item.seenCount === 0) return 0
  switch (item.level) {
    case 'unseen': return 1
    case 'seen_today': return item.streak >= 2 ? 3 : 2
    case 'next_day': return 3
    case 'solid': return 4
  }
}

export const isDue = (item: ItemProgress | undefined, now: number) => item !== undefined && item.nextDueAt !== null && item.nextDueAt <= now

// ---------------------------------------------------------------- 路线

export const isExamPassed = (progress: UserProgressState, examId: ExamId) => progress.exams[examId]?.passed ?? false

/** 前几站算已达标。考过后面的站，前面的站一并算过（跳级）。 */
export const clearedStationCount = (progress: UserProgressState) => STATIONS.findLastIndex((station) => isExamPassed(progress, station.examId)) + 1

function clearedKanaOrder(progress: UserProgressState): number {
  const cleared = clearedStationCount(progress)
  return cleared >= 2 ? LAST_KANA_ORDER : cleared === 1 ? LAST_HIRAGANA_ORDER : 0
}

/** 考试跳过的站里教过这个字。少见外来音归在句子站，那一站考过才算。 */
const isKanaCleared = (progress: UserProgressState, item: KanaItem, repo: ContentRepo) =>
  isDeferredKana(item) ? clearedStationCount(progress) >= 3 : repo.groupOrder(item.group_id) <= clearedKanaOrder(progress)

const knownShare = (progress: UserProgressState, ids: readonly string[]) =>
  ids.length === 0 ? 1 : ids.filter((id) => levelOf(progress, id) !== 'unseen').length / ids.length

/** 五十音图上这个字亮不亮：答对过，或考试跳过了它所在的那一站。 */
export const isKanaLit = (progress: UserProgressState, id: string, repo: ContentRepo = contentRepo) => {
  const item = repo.kanaById.get(id)
  return levelOf(progress, id) !== 'unseen' || (item !== undefined && isKanaCleared(progress, item, repo))
}

/** 整课都见过，且大部分当课答对过。个别没记住的交给复习，不卡住下一课。 */
export const isLessonDone = (progress: UserProgressState, lesson: Lesson, ratio: number) =>
  lesson.itemIds.every((id) => hasMet(progress, id)) && knownShare(progress, lesson.itemIds) >= ratio

/**
 * 正经教过的假名：看过讲解卡，或者隔天还认得，或者这一课的字至少一半都见过（没有讲解卡的方案）。
 * 旧存档里有从「3 分钟体验」混进来的零星几个字，只答过题、没教过，不能拿来考。
 */
export function wasTaught(progress: UserProgressState, id: string, repo: ContentRepo = contentRepo): boolean {
  const item = progress.items[id]
  if (!item || item.seenCount === 0) return false
  if (item.seenCount > item.correctCount + item.wrongCount || levelRank(item.level) >= levelRank('next_day')) return true
  const lesson = curriculumOf(repo).find((entry) => entry.module === 'kana' && entry.itemIds.includes(id))
  return lesson !== undefined && lesson.itemIds.filter((other) => hasMet(progress, other)).length * 2 >= lesson.itemIds.length
}

/** 用户可以当作认识的假名：教过的，加上考试跳过的。 */
export const knownKana = (progress: UserProgressState, repo: ContentRepo = contentRepo): Set<string> =>
  new Set(repo.kana.kana.filter((item) => isTaughtKana(item) && (wasTaught(progress, item.id, repo) || isKanaCleared(progress, item, repo))).map((item) => item.char))

/** 从第一组起连续整组见过的假名组数：决定推荐模式能用哪些句子和词。推迟学的外来音不算在内，句子里用不到。 */
export function learnedKanaOrder(progress: UserProgressState, repo: ContentRepo = contentRepo): number {
  let order = clearedKanaOrder(progress)
  for (const group of repo.kana.groups.slice(order)) {
    if (!(repo.coreKanaByGroup.get(group.id) ?? []).every((item) => isDeferredKana(item) || hasMet(progress, item.id))) break
    order = group.order_no
  }
  return order
}

function unlockGroups(progress: UserProgressState, preset: CourseDesignPreset, repo: ContentRepo): number {
  let order = Math.max(progress.unlockedKanaGroupOrder, Math.min(LAST_KANA_ORDER, clearedKanaOrder(progress) + 1))
  while (order < LAST_KANA_ORDER) {
    const group = repo.kana.groups.find((entry) => entry.order_no === order)
    const lessons = curriculumOf(repo).filter((lesson) => lesson.groupId === group?.id)
    // 有基础字的组只看基础字：浊音攒到后面的课，不挡下一组。
    const base = lessons.filter((lesson) => lesson.id.endsWith('_base'))
    if (!(base.length > 0 ? base : lessons).every((lesson) => knownShare(progress, lesson.itemIds) >= preset.unlockNextGroupRatio)) break
    order += 1
  }
  return order
}

// ---------------------------------------------------------------- 记分

/**
 * 下一次间隔（天）。上次的间隔直接由 nextDueAt - lastSeenAt 得出，不另存字段。
 * 没到期就反复刷同一题，间隔保持不变，避免一天之内冲到 30 天。
 */
function nextIntervalDays(item: ItemProgress, now: number, steps: readonly number[]): number {
  const last = item.lastSeenAt !== null && item.nextDueAt !== null ? daysBetween(item.lastSeenAt, item.nextDueAt) : 0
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
  /** 片假名技能词：没错过就不排复习。 */
  reviewOnlyAfterMistake: boolean
  now: number
}

/** 日期够不够撑起「稳了」：天数够，而且头尾至少跨两周。 */
export const spansSolid = (days: readonly string[]) => days.length >= SOLID_DAYS && daySpan(days) >= SOLID_SPAN_DAYS

const levelByDays = (days: readonly string[], hardEvidence: boolean): MasteryLevel =>
  hardEvidence && spansSolid(days) ? 'solid' : days.length >= NEXT_DAY_DAYS ? 'next_day' : 'seen_today'

const higher = (a: MasteryLevel, b: MasteryLevel) => (levelRank(a) >= levelRank(b) ? a : b)

function updateItem(item: ItemProgress, answer: Answer, preset: CourseDesignPreset): ItemProgress {
  const { now } = answer
  const seen = { ...item, seenCount: item.seenCount + 1, hintCount: item.hintCount + (answer.hintUsed ? 1 : 0) }
  // 只看了讲解卡：记下见过，不算认得，也不动复习时间。
  if (answer.isExposure) return { ...seen, lastSeenAt: item.lastSeenAt ?? now }

  const avgRtMs = answer.rtMs === null ? item.avgRtMs : Math.round(item.avgRtMs === null ? answer.rtMs : item.avgRtMs * 0.7 + answer.rtMs * 0.3)

  if (!answer.correct) {
    const level: MasteryLevel = item.level === 'solid' ? 'next_day' : item.level === 'unseen' ? 'unseen' : 'seen_today'
    return {
      ...seen,
      level,
      // 日期跟着等级一起退：想回到原来的等级，必须再隔一天答对，当天补对不算。
      distinctDays: level === 'next_day' ? item.distinctDays.slice(-1) : [],
      wrongCount: item.wrongCount + 1,
      streak: 0,
      avgRtMs,
      lastSeenAt: now,
      nextDueAt: now + preset.retryAfterMinutes * MINUTE,
      hardEvidencePassed: false,
    }
  }

  const isReading = item.module === 'reading'
  const steps = isReading ? preset.readingIntervalDays : preset.intervalDays
  const schedule = (days: number) => (answer.reviewOnlyAfterMistake && item.wrongCount === 0 ? null : startOfDay(now, days))
  const correctCount = item.correctCount + 1
  if (answer.hintUsed)
    // 靠提示答对：最多算今天认过，不记日期、不加连胜，明天再看一次。
    return { ...seen, level: higher(item.level, 'seen_today'), correctCount, avgRtMs, lastSeenAt: now, nextDueAt: schedule(steps[0]) }

  const distinctDays = [...new Set([...item.distinctDays, dayKey(now)])].sort().slice(-MAX_DAYS_KEPT)
  const hardEvidencePassed = item.hardEvidencePassed || answer.isHardEvidence
  const level = higher(item.level, levelByDays(distinctDays, hardEvidencePassed))
  return {
    ...seen,
    level,
    distinctDays,
    correctCount,
    streak: item.streak + 1,
    avgRtMs,
    lastSeenAt: now,
    nextDueAt: isReading && level === 'solid' ? null : schedule(nextIntervalDays(item, now, steps)),
    hardEvidencePassed,
  }
}

export interface ProgressDeps {
  registry?: GeneratorRegistry
  repo?: ContentRepo
  preset?: CourseDesignPreset
}

/** 纯函数：不修改传入的 progress。是否硬证据以注册表为准，不信任调用方。 */
export function applyExerciseResult(progress: UserProgressState, result: ExerciseResult, deps: ProgressDeps = {}): UserProgressState {
  const { registry = defaultRegistry, repo = contentRepo, preset = getPreset(progress.activePresetId) } = deps
  const generator = registry.get(result.generatorId)
  const isExposure = generator?.isExposure ?? false
  const items = { ...progress.items }
  const recovered = new Set<string>()
  for (const { itemId, correct, rtMs } of result.items) {
    if (repo.moduleById.get(itemId) !== result.module) continue
    const word = repo.vocabById.get(itemId)
    items[itemId] = updateItem(
      items[itemId] ?? createItemProgress(itemId, result.module),
      {
        correct,
        rtMs,
        hintUsed: result.hintUsed,
        isHardEvidence: generator?.isHardEvidence ?? false,
        isExposure,
        reviewOnlyAfterMistake: word !== undefined && vocabTierOf(word) === 'katakana_skill',
        now: result.answeredAt,
      },
      preset,
    )
    if (correct && !result.hintUsed && !isExposure) recovered.add(itemId)
  }
  const next = { ...progress, items, priorityWarmupIds: progress.priorityWarmupIds.filter((id) => !recovered.has(id)), updatedAt: result.answeredAt }
  return { ...next, unlockedKanaGroupOrder: unlockGroups(next, preset, repo) }
}

/** 考过阶段考试后重新计算开放到哪一组。 */
export const refreshUnlocks = (progress: UserProgressState, deps: ProgressDeps = {}): UserProgressState => ({
  ...progress,
  unlockedKanaGroupOrder: unlockGroups(progress, deps.preset ?? getPreset(progress.activePresetId), deps.repo ?? contentRepo),
})

/** 出关检验重考两次仍不稳的项：排到下次复习最前面。 */
export const parkForWarmup = (progress: UserProgressState, itemIds: readonly string[]): UserProgressState =>
  itemIds.length === 0 ? progress : { ...progress, priorityWarmupIds: [...new Set([...progress.priorityWarmupIds, ...itemIds])] }

/** 把一次作答换算成逐项结果。连读冲刺的反应时折算成每个字的用时。 */
export function toExerciseResult(
  exercise: Exercise,
  answer: { correct: boolean; answeredAt: number; rtMs?: number; hintUsed?: boolean; wrongItemIds?: readonly string[] },
): ExerciseResult {
  // 一次读一整个词的题，用时折算到每个字。
  const chars = exercise.kind === 'kana_word_sprint' ? exercise.charCount : exercise.kind === 'kana_word_read' ? exercise.itemIds.length : 1
  const rtMs = answer.rtMs === undefined ? null : Math.round(answer.rtMs / chars)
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

// ---------------------------------------------------------------- 每天学了几课

export const sessionsOn = (progress: UserProgressState, now: number) => (progress.todayDate === dayKey(now) ? progress.todaySessionsCount : 0)

/** 只是提醒，任何时候都能接着学。 */
export function gentleRestTip(progress: UserProgressState, now: number): string | null {
  const count = sessionsOn(progress, now)
  return count < REST_TIP_FROM ? null : `今天已经学了 ${count} 课。想继续随时可以；歇一晚再来，会记得更牢。`
}

export function completeSession(progress: UserProgressState, input: { seconds: number; now: number; step?: SessionPlan['step']; weaknessDrillExamId?: ExamId }): UserProgressState {
  const { now, step = null, weaknessDrillExamId } = input
  const today = dayKey(now)
  const sameDay = progress.todayDate === today
  const drilled = weaknessDrillExamId && progress.exams[weaknessDrillExamId]
  return {
    ...progress,
    completedSessions: progress.completedSessions + 1,
    totalStudySeconds: progress.totalStudySeconds + Math.max(0, Math.round(input.seconds)),
    todayDate: today,
    todaySessionsCount: sameDay ? progress.todaySessionsCount + 1 : 1,
    newLessonsSinceReview: step === 'lesson' ? progress.newLessonsSinceReview + 1 : step === 'consolidation' ? 0 : progress.newLessonsSinceReview,
    lastSessionAt: now,
    exams: weaknessDrillExamId && drilled ? { ...progress.exams, [weaknessDrillExamId]: { ...drilled, drilledAt: now } } : progress.exams,
    updatedAt: now,
  }
}

// ---------------------------------------------------------------- 学前学后对比

/** 学之前的成绩只记第一次；学之后的可以更新。 */
export function recordBaseline(progress: UserProgressState, stage: 'before' | 'after', answers: readonly BaselineAnswer[]): UserProgressState {
  if (stage === 'before' && progress.baselineAnswers.before.length > 0) return progress
  return { ...progress, baselineAnswers: { ...progress.baselineAnswers, [stage]: [...answers] } }
}
