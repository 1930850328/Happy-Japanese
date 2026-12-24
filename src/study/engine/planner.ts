import { contentRepo, isTaughtKana, type ContentRepo } from './contentRepo.ts'
import { chunkEvenly, curriculumOf, LAST_KANA_ORDER, SKELETON_POINTS_PER_LESSON, STATIONS, type Lesson } from './curriculum.ts'
import { daysBetween } from './days.ts'
import { buildBaselineExercises, buildExam, EXAMS, weaknessTargets } from './exams.ts'
import { buildRealJapaneseEgg } from './generators/kanaGenerators.ts'
import {
  clearedStationCount, gentleRestTip, hasMet, isDue, isExamPassed, isLessonDone, knownKana, learnedKanaOrder, levelOf, levelRank, sessionsOn, sessionsYesterday, stageOf,
} from './progress.ts'
import { defaultRegistry, type GeneratorRegistry } from './registry.ts'
import { createRng, type Rng } from './rng.ts'
import type {
  CourseDesignPreset,
  Exercise,
  ExerciseGenerator,
  ExerciseKind,
  ExercisePhase,
  ExerciseRole,
  GeneratorContext,
  ItemProgress,
  LadderStage,
  SessionOptions,
  SessionPlan,
  StudyModule,
  UserProgressState,
} from './types.ts'
import { vocabTierOf } from './vocab.ts'

export { computeDashboardStats } from './dashboard.ts'
export { applyExerciseResult } from './progress.ts'

const HOUR = 3_600_000
/** 离上次练习这么久，才需要正式热身。 */
const WARMUP_GAP_MS = 4 * HOUR
/** 断学超过这么多天，先来一节回归热身。 */
const COMEBACK_DAYS = 7
const COMEBACK_SIZE = 10
/** 隔这么多天复测骨架时，换成没见过的第 3 句。 */
const HOLDOUT_REVIEW_DAYS = 7
/** 骨架学到三分之一，真文开始进入推荐路线。 */
const READING_FROM_SKELETON_SHARE = 1 / 3

export interface PlannerDeps {
  registry?: GeneratorRegistry
  repo?: ContentRepo
}

interface Env {
  repo: ContentRepo
  registry: GeneratorRegistry
  preset: CourseDesignPreset
  progress: UserProgressState
  rng: Rng
  now: number
  allowLocked: boolean
  /** 出题素材最多用到第几组。 */
  maxKanaOrder: number
  /** 整组都见过的假名组数；推荐模式只推假名全学过的句子和词。 */
  learnedOrder: number
  /** 见过的假名。学新字时随讲解卡逐个加入，所以后面的题能用、前面的不能。 */
  seenKana: Set<string>
}

interface Target {
  id: string
  role: ExerciseRole
}

interface AddOptions {
  phase: ExercisePhase
  stage?: LadderStage
  pin?: string
  sentenceScope?: GeneratorContext['sentenceScope']
  /** 出关检验要重考刚练过的素材，不受「已用过」限制。 */
  allowRepeat?: boolean
}

/** 会话构建过程中的状态：已用素材、各题型次数、每个学习项出现了几次。 */
class Session {
  readonly exercises: Exercise[] = []
  private readonly env: Env
  private used = new Set<string>()
  private readonly kindCount = new Map<string, number>()
  private readonly touched = new Map<string, number>()

  constructor(env: Env) {
    this.env = env
  }

  touches = (id: string) => this.touched.get(id) ?? 0

  /** 忘掉已用素材，只在单项练习要重复同一批内容时用。 */
  allowRepeats() {
    this.used = new Set()
  }

  addWith(generator: ExerciseGenerator, target: Target, options: AddOptions): boolean {
    const { repo, rng, maxKanaOrder, allowLocked, seenKana, progress } = this.env
    const { phase, pin, sentenceScope, allowRepeat, stage = stageOf(progress.items[target.id]) } = options
    const exercise = generator.generate({
      repo, rng, targetId: target.id, stage, maxKanaOrder, allowLocked, seenKana, pin, sentenceScope, used: allowRepeat ? new Set() : this.used,
    })
    if (!exercise) return false
    this.used.add(`${exercise.kind}:${exercise.contentKey}`)
    this.kindCount.set(generator.id, (this.kindCount.get(generator.id) ?? 0) + 1)
    this.touched.set(target.id, this.touches(target.id) + 1)
    this.exercises.push({ ...exercise, id: `${this.exercises.length + 1}:${exercise.id}`, role: target.role, phase })
    return true
  }

  /** 按题型出题；方案里没有启用这种题型时返回 false。 */
  add(module: StudyModule, kind: ExerciseKind, target: Target, options: AddOptions): boolean {
    const generator = this.env.registry.forPreset(this.env.preset, module).find((entry) => entry.kind === kind)
    return generator !== undefined && this.addWith(generator, target, options)
  }

  /** 按掌握度挑一种合适的题型，越不提示的越优先，同时避免一种题型刷屏。 */
  addByStage(module: StudyModule, target: Target, options: AddOptions): boolean {
    const stage = options.stage ?? stageOf(this.env.progress.items[target.id])
    const cost = (generator: ExerciseGenerator) => (this.kindCount.get(generator.id) ?? 0) - generator.minStage * 1.5
    return this.env.registry
      .forPreset(this.env.preset, module)
      .filter((generator) => !generator.isExposure && generator.minStage <= stage && generator.maxStage >= stage)
      .sort((a, b) => cost(a) - cost(b))
      .some((generator) => this.addWith(generator, target, options))
  }

  /** 从目标里挑这节课碰得最少的那个，出一道指定题型。 */
  addForLeastTouched(module: StudyModule, kind: ExerciseKind, targets: readonly Target[], options: AddOptions): boolean {
    const last = this.exercises.at(-1)?.itemIds[0]
    return [...targets]
      .sort((a, b) => this.touches(a.id) - this.touches(b.id) || Number(a.id === last) - Number(b.id === last))
      .some((target) => this.add(module, kind, target, options))
  }
}

// ---------------------------------------------------------------- 第 1 步：温故

const byWeakness = (progress: UserProgressState) => (a: string, b: string) =>
  levelRank(levelOf(progress, a)) - levelRank(levelOf(progress, b)) || (progress.items[a]?.lastSeenAt ?? 0) - (progress.items[b]?.lastSeenAt ?? 0)

/** 按需查阅的词不主动拿来复习；毕业考短文不提前露面。 */
function isReviewable(env: Env, item: ItemProgress): boolean {
  if (item.seenCount === 0 || !env.repo.moduleById.has(item.id)) return false
  const word = env.repo.vocabById.get(item.id)
  if (word) return vocabTierOf(word) !== 'on_demand'
  return item.module !== 'reading' || (env.repo.passageById.has(item.id) && env.repo.moduleIds.reading.includes(item.id))
}

const isWeakToday = (env: Env, item: ItemProgress) => item.streak === 0 && item.wrongCount > 0 && item.lastSeenAt !== null && daysBetween(item.lastSeenAt, env.now) === 0

/** 正在学的易混字：对方也见过了，现在最容易搞混。 */
function isActivelyConfusable(env: Env, item: ItemProgress): boolean {
  const char = env.repo.kanaById.get(item.id)?.char ?? ''
  return (env.repo.confusablesByChar.get(char) ?? []).some((entry) => entry.members.some((member) => member !== char && env.seenKana.has(member)))
}

/** 到期的内容：出关没过的最先，其次易混、不稳、拖得久的。 */
function reviewCandidates(env: Env, exclude: ReadonlySet<string>, module?: StudyModule): ItemProgress[] {
  const { progress, now } = env
  const priority = new Set(progress.priorityWarmupIds)
  return Object.values(progress.items)
    .filter((item) => isReviewable(env, item) && !exclude.has(item.id) && (!module || item.module === module) && (priority.has(item.id) || isDue(item, now)))
    .map((item) => ({ item, first: Number(priority.has(item.id)), confusable: Number(item.module === 'kana' && isActivelyConfusable(env, item)) }))
    .sort(
      (a, b) =>
        b.first - a.first || b.confusable - a.confusable || levelRank(a.item.level) - levelRank(b.item.level) || (a.item.nextDueAt ?? 0) - (b.item.nextDueAt ?? 0),
    )
    .map(({ item }) => item)
}

/** 各模块轮流取，谁也不会一直排不上。 */
function interleave(items: readonly ItemProgress[]): ItemProgress[] {
  const queues = (['kana', 'skeleton', 'vocab', 'reading'] as const).map((module) => items.filter((item) => item.module === module))
  return Array.from({ length: Math.max(0, ...queues.map((queue) => queue.length)) }, (_, index) => queues.flatMap((queue) => queue.slice(index, index + 1))).flat()
}

function warmupLimit(env: Env): { limit: number; carryOver: boolean } {
  const { progress, preset, now } = env
  if (progress.lastSessionAt === null) return { limit: 0, carryOver: false }
  const newDay = daysBetween(progress.lastSessionAt, now) > 0
  // 同一天接着学：只带一两道刚才没答好的，不重新热身。
  if (!newDay && now - progress.lastSessionAt < WARMUP_GAP_MS) return { limit: preset.warmup.sameDay, carryOver: true }
  // 昨天学得越多，今天第一课热身越长。
  const extra = sessionsOn(progress, now) === 0 ? Math.max(0, sessionsYesterday(progress, now) - 1) : 0
  return { limit: Math.min(preset.warmup.maxAfterHeavyDay, preset.warmup.max + extra), carryOver: false }
}

function addReview(session: Session, env: Env, item: ItemProgress, phase: ExercisePhase, allowRepeat = false): boolean {
  const rested = item.lastSeenAt !== null && daysBetween(item.lastSeenAt, env.now) >= HOLDOUT_REVIEW_DAYS
  const target: Target = { id: item.id, role: 'review' }
  // 第 3 句的假名还没学过时，退回平时的例句。
  if (item.module === 'skeleton' && rested && session.addByStage('skeleton', target, { phase, allowRepeat, sentenceScope: 'holdout' })) return true
  return session.addByStage(item.module, target, { phase, allowRepeat })
}

function addWarmup(session: Session, env: Env, lessonIds: readonly string[], cap: number, module?: StudyModule) {
  const { limit, carryOver } = warmupLimit(env)
  const exclude = new Set(lessonIds)
  const priority = new Set(env.progress.priorityWarmupIds)
  let items = reviewCandidates(env, exclude, module)
  if (carryOver) {
    const weak = Object.values(env.progress.items).filter((item) => isReviewable(env, item) && !exclude.has(item.id) && (!module || item.module === module) && isWeakToday(env, item))
    items = [...new Set([...items.filter((item) => priority.has(item.id)), ...weak])]
  } else if (!module) items = [...items.filter((item) => priority.has(item.id)), ...interleave(items.filter((item) => !priority.has(item.id)))]
  const max = Math.min(limit, cap)
  for (const item of items) {
    if (session.exercises.length >= max) break
    addReview(session, env, item, 'warmup')
  }
}

// ---------------------------------------------------------------- 假名课

/** 5 个字拆成 2 + 3：学两个马上认，再学三个马上认。 */
function splitBatches<T>(items: readonly T[]): T[][] {
  if (items.length <= 3) return [[...items]]
  const first = Math.floor(items.length / 2)
  return [items.slice(0, first), items.slice(first)]
}

/** 正课（不含热身）的目标步数。 */
const KANA_CORE_STEPS = 22
const DRILL_ORDER: ExerciseKind[] = ['kana_font_hunt', 'kana_word_fill', 'kana_confusable_duel', 'kana_word_fill', 'kana_romaji_input', 'kana_confusable_duel', 'kana_word_fill', 'kana_romaji_input']
/** 某种题型暂时出不了（比如还没有易混对）时，用这些补足。 */
const DRILL_FILLERS: ExerciseKind[] = ['kana_romaji_input', 'kana_word_fill', 'kana_font_hunt', 'kana_word_sprint', 'kana_choice']

function planKanaLesson(env: Env, ids: readonly string[], warmupModule?: StudyModule): Exercise[] {
  const { progress, repo, rng, seenKana } = env
  const session = new Session(env)
  addWarmup(session, env, ids, Number.POSITIVE_INFINITY, warmupModule)
  const targets = ids.map((id): Target => ({ id, role: levelOf(progress, id) === 'unseen' ? 'new' : 'practice' }))
  const meet = (id: string) => seenKana.add(repo.kanaById.get(id)?.char ?? '')
  const start = session.exercises.length

  // 第 2 步：分批学新。全都认过的课直接进入混练。
  if (targets.some((target) => target.role === 'new'))
    for (const batch of splitBatches(targets)) {
      for (const target of batch) {
        meet(target.id)
        if (target.role === 'new') session.add('kana', 'kana_intro', target, { phase: 'learn', stage: 0 })
      }
      for (const target of rng.shuffle(batch)) session.add('kana', 'kana_choice', target, { phase: 'learn', stage: 1 })
    }

  // 第 3 步：混练。每次都挑这节课碰得最少的字。
  const learned = session.exercises.length - start
  const drillSize = Math.max(6, Math.min(8, KANA_CORE_STEPS - learned - targets.length))
  const limit = session.exercises.length + drillSize
  const drill = (kind: ExerciseKind, pool: readonly Target[] = targets) =>
    session.exercises.length < limit && session.addForLeastTouched('kana', kind, rng.shuffle(pool), { phase: 'drill', stage: 2 })
  const undrilled = () => targets.filter((target) => !session.exercises.some((exercise) => exercise.phase === 'drill' && exercise.itemIds[0] === target.id))
  for (const kind of DRILL_ORDER) {
    // 剩下的名额刚好够还没练到的字时，留给它们。
    const waiting = undrilled()
    drill(kind, waiting.length >= limit - session.exercises.length ? waiting : targets)
  }
  while (session.exercises.length < limit && (DRILL_FILLERS.some((kind) => drill(kind, undrilled())) || DRILL_FILLERS.some((kind) => drill(kind))));

  // 第 4 步：全部新字无提示再来一遍。ー、っ 没有自己的读音，改成选读法。
  for (const target of rng.shuffle(targets)) {
    const options: AddOptions = { phase: 'checkout', stage: 3, allowRepeat: true }
    if (!session.add('kana', 'kana_romaji_input', target, options)) session.add('kana', 'kana_choice', target, options)
  }
  return session.exercises
}

/** 点名学某一组：基础字没学完先学基础字，然后是本组的变形字，都学过就挑最不稳的巩固。 */
function kanaGroupTargets(env: Env, groupId: string): { ids: string[]; before: Lesson[] } {
  const { repo, progress, preset } = env
  const lessons = curriculumOf(repo).filter((lesson) => lesson.module === 'kana')
  const ownLessons = lessons.filter((lesson) => lesson.groupId === groupId)
  const own = (repo.coreKanaByGroup.get(groupId) ?? []).map((item) => item.id)
  const base = ownLessons.find((lesson) => lesson.id.endsWith('_base'))
  // 排在本组第一课之前的内容，按教学顺序视为已经学过。
  const before = lessons.slice(0, lessons.indexOf(ownLessons[0]))
  if (base && !isLessonDone(progress, base, preset.unlockNextGroupRatio)) return { ids: base.itemIds, before }
  const variants = own.filter((id) => !base?.itemIds.includes(id))
  const parts = base ? [variants] : ownLessons.map((lesson) => lesson.itemIds)
  const next = parts.find((ids) => ids.length > 0 && !isLessonDone(progress, { ...ownLessons[0], itemIds: ids }, preset.unlockNextGroupRatio))
  return { ids: next ?? [...own].sort(byWeakness(progress)).slice(0, 5), before: base ? [...before, base] : before }
}

// ---------------------------------------------------------------- 骨架课

const SKELETON_CORE_STEPS = 15
const MAX_SKELETON_WARMUP = 3
const MAX_TRAPS = 3

function planSkeletonLesson(env: Env, ids: readonly string[], warmupModule?: StudyModule): Exercise[] {
  const { progress, rng } = env
  const session = new Session(env)
  addWarmup(session, env, ids, MAX_SKELETON_WARMUP, warmupModule)
  const targets = ids.map((id): Target => ({ id, role: levelOf(progress, id) === 'unseen' ? 'new' : 'practice' }))
  const limit = session.exercises.length + SKELETON_CORE_STEPS - targets.length
  const room = () => session.exercises.length < limit

  for (const target of targets) session.add('skeleton', 'skeleton_contrast', target, { phase: 'learn', stage: 0 })
  for (const target of targets) session.add('skeleton', 'skeleton_evidence', target, { phase: 'learn', stage: 1 })
  for (let count = 0; count < MAX_TRAPS && room(); count += 1)
    if (!session.addForLeastTouched('skeleton', 'skeleton_trap_judge', rng.shuffle(targets), { phase: 'drill', stage: 1 })) break
  while (room() && session.addForLeastTouched('skeleton', 'skeleton_evidence', targets, { phase: 'drill', stage: 2 }));
  // 每个点只有两句能用，不够时让最生的点再来一次。
  while (room() && session.addForLeastTouched('skeleton', 'skeleton_evidence', targets, { phase: 'drill', stage: 2, allowRepeat: true }));

  for (const target of rng.shuffle(targets)) {
    const options: AddOptions = { phase: 'checkout', stage: 3 }
    if (!session.add('skeleton', 'skeleton_evidence', target, options)) session.add('skeleton', 'skeleton_evidence', target, { ...options, allowRepeat: true })
  }
  return session.exercises
}

// ---------------------------------------------------------------- 词和短文

const KATAKANA_PER_VOCAB_LESSON = 3
const VOCAB_CHECKOUT = 5

function planVocabLesson(env: Env, ids: readonly string[]): Exercise[] {
  const { repo, progress, rng, learnedOrder } = env
  const session = new Session(env)
  addWarmup(session, env, ids, Number.POSITIVE_INFINITY)
  const targets = ids.map((id): Target => ({ id, role: levelOf(progress, id) === 'unseen' ? 'new' : 'practice' }))
  for (const target of targets) session.addByStage('vocab', target, { phase: 'learn', stage: 0 })
  // 片假名词只练拼读，每次换几个没见过的。
  const katakana = (repo.vocabByTier.get('katakana_skill') ?? []).filter((item) => repo.groupOrder(item.min_kana_group_id) <= learnedOrder && !hasMet(progress, item.id))
  for (const item of katakana.slice(0, KATAKANA_PER_VOCAB_LESSON)) session.addByStage('vocab', { id: item.id, role: 'practice' }, { phase: 'drill', stage: 0 })
  for (const target of rng.shuffle(targets).slice(0, VOCAB_CHECKOUT)) session.addByStage('vocab', target, { phase: 'checkout', stage: 3, allowRepeat: true })
  return session.exercises
}

function addPassage(session: Session, target: Target, stage?: LadderStage) {
  session.add('reading', 'reading_guided', target, { phase: 'learn', stage })
  session.add('reading', 'reading_spot_check', target, { phase: 'drill', stage })
}

function planReadingLesson(env: Env, ids: readonly string[]): Exercise[] {
  const session = new Session(env)
  addWarmup(session, env, ids, Number.POSITIVE_INFINITY)
  for (const id of ids) addPassage(session, { id, role: levelOf(env.progress, id) === 'unseen' ? 'new' : 'practice' })
  return session.exercises
}

/** 自由练习：到期的 → 没学过的 → 最不稳的。 */
function pickForPractice(env: Env, ids: readonly string[]): Target[] {
  const { progress, now } = env
  const met = ids.filter((id) => hasMet(progress, id)).sort(byWeakness(progress))
  const due = met.filter((id) => isDue(progress.items[id], now)).slice(0, env.preset.warmup.max)
  return [
    ...due.map((id): Target => ({ id, role: 'review' })),
    ...ids.filter((id) => !hasMet(progress, id)).map((id): Target => ({ id, role: 'new' })),
    ...met.filter((id) => !due.includes(id)).map((id): Target => ({ id, role: 'practice' })),
  ]
}

function planVocabPractice(env: Env, ids: readonly string[], size: number): Exercise[] {
  const session = new Session(env)
  for (const target of pickForPractice(env, ids)) {
    if (session.exercises.length >= size) break
    session.addByStage('vocab', target, { phase: 'drill' })
  }
  return session.exercises
}

/** 只练某一种题型：忽略阶段限制，内容不够就换素材再来一轮。 */
function planSingleKind(env: Env, module: StudyModule, ids: readonly string[], kind: ExerciseKind, size: number): Exercise[] {
  const generator = env.registry.byModule(module).find((item) => item.kind === kind)
  if (!generator) throw new Error(`${module} 没有题型 ${kind}`)
  const session = new Session(env)
  const targets = pickForPractice(env, ids)
  let idlePasses = 0
  while (session.exercises.length < size && idlePasses < 2) {
    const before = session.exercises.length
    for (const target of targets) {
      if (session.exercises.length >= size) break
      session.addWith(generator, target, { phase: 'drill' })
    }
    // 看过一遍的讲解卡没必要重复。
    if (generator.isExposure) break
    if (session.exercises.length > before) idlePasses = 0
    else {
      idlePasses += 1
      session.allowRepeats()
    }
  }
  return session.exercises
}

// ---------------------------------------------------------------- 推荐模式

/** 路线上的下一课。平假名过关前只有平假名；之后几条线齐头并进，谁落后先学谁。 */
export function nextLesson(progress: UserProgressState, preset: CourseDesignPreset, repo: ContentRepo = contentRepo): Lesson | null {
  const cleared = clearedStationCount(progress)
  const learned = learnedKanaOrder(progress, repo)
  const isReadable = (id: string) => {
    const sentences = repo.sentencesByPoint.get(id)?.slice(0, 2).map((sentence) => sentence.min_kana_group_id)
    const groups = sentences ?? [repo.vocabById.get(id)?.min_kana_group_id ?? repo.passageById.get(id)?.min_kana_group_id ?? '']
    return groups.some((groupId) => repo.groupOrder(groupId) <= learned)
  }
  const trackState = (track: Lesson['track']) => {
    const lessons = curriculumOf(repo).filter((lesson) => lesson.track === track)
    const station = STATIONS.findIndex((entry) => entry.tracks.includes(track))
    const open = station < cleared ? [] : lessons.filter((lesson) => !isLessonDone(progress, lesson, preset.unlockNextGroupRatio))
    return { share: 1 - open.length / lessons.length, next: open.find((lesson) => lesson.module === 'kana' || lesson.itemIds.every(isReadable)) }
  }
  const hiragana = trackState('hiragana').next
  if (hiragana) return hiragana
  const skeleton = trackState('skeleton')
  const tracks = [trackState('katakana'), skeleton, trackState('vocab'), ...(skeleton.share >= READING_FROM_SKELETON_SHARE ? [trackState('reading')] : [])]
  return tracks.filter((track) => track.next).sort((a, b) => a.share - b.share)[0]?.next ?? null
}

function planLesson(env: Env, lesson: Lesson): Exercise[] {
  switch (lesson.module) {
    case 'kana': return planKanaLesson(env, lesson.itemIds)
    case 'skeleton': return planSkeletonLesson(env, lesson.itemIds)
    case 'vocab': return planVocabLesson(env, lesson.itemIds)
    case 'reading': return planReadingLesson(env, lesson.itemIds)
  }
}

/** 只拿真正快忘掉的：离上次越久、原来记得越浅，越靠前。不够就换题型再来一轮。 */
function planReviewOnly(env: Env, size: number): Exercise[] {
  const { progress, now } = env
  const forgetting = (item: ItemProgress) => {
    const interval = item.lastSeenAt !== null && item.nextDueAt !== null ? Math.max(1, daysBetween(item.lastSeenAt, item.nextDueAt)) : 1
    return item.lastSeenAt === null ? 0 : daysBetween(item.lastSeenAt, now) / interval
  }
  const priority = new Set(progress.priorityWarmupIds)
  const items = Object.values(progress.items)
    .filter((item) => isReviewable(env, item))
    .sort((a, b) => Number(priority.has(b.id)) - Number(priority.has(a.id)) || Number(isDue(b, now)) - Number(isDue(a, now)) || forgetting(b) - forgetting(a))
  const session = new Session(env)
  for (const allowRepeat of [false, false, true, true])
    for (const item of items) {
      if (session.exercises.length >= size) return session.exercises
      addReview(session, env, item, 'warmup', allowRepeat)
    }
  return session.exercises
}

// ---------------------------------------------------------------- 补弱特训

const WEAKNESS_ITEMS = 6
/** 约 3 分钟。 */
const WEAKNESS_SIZE = 12

function planWeaknessDrill(env: Env, ids: readonly string[]): Exercise[] {
  const { repo, rng, registry, preset } = env
  // 补弱要用到全部题型，不受当前方案删减影响。
  const idsOf = (module: StudyModule) => registry.byModule(module).map((generator) => generator.id)
  const sequences = { kana: idsOf('kana'), skeleton: idsOf('skeleton'), vocab: idsOf('vocab'), reading: idsOf('reading') }
  const session = new Session({ ...env, preset: { ...preset, sequences } })
  const targets = ids.slice(0, WEAKNESS_ITEMS).map((id): Target => ({ id, role: 'practice' }))
  const moduleOf = (target: Target) => repo.moduleById.get(target.id) ?? 'kana'
  const rounds: Record<StudyModule, ExerciseKind[]> = {
    kana: ['kana_choice', 'kana_confusable_duel', 'kana_word_fill', 'kana_font_hunt'],
    skeleton: ['skeleton_contrast', 'skeleton_trap_judge', 'skeleton_evidence', 'skeleton_evidence'],
    vocab: ['vocab_hiragana_recall', 'vocab_katakana_decode', 'vocab_false_friend_trap'],
    reading: ['reading_guided', 'reading_spot_check'],
  }
  const practiceSize = WEAKNESS_SIZE - targets.length
  for (let round = 0; round < 4; round += 1)
    for (const target of targets) {
      const module = moduleOf(target)
      const kind = rounds[module][round]
      // 短文要读完再答，不能只排到一半。
      if (!kind || (module !== 'reading' && session.exercises.length >= practiceSize)) continue
      session.add(module, kind, target, { phase: round === 0 ? 'learn' : 'drill', stage: 1 })
    }
  for (const target of rng.shuffle(targets)) {
    const module = moduleOf(target)
    if (module !== 'reading') session.addByStage(module, target, { phase: 'checkout', stage: 3, allowRepeat: true })
  }
  return session.exercises
}

// ---------------------------------------------------------------- 全景体验

/** 反差最大的几个假朋友，体验里只从这里挑。 */
export const SHOWCASE_FALSE_FRIENDS = ['手紙', '大丈夫', '勉強', '我慢', '娘']
const SHOWCASE_TRAP = '兄が弟に殴られた。'
/** 同时有口语还原和长修饰折叠的 L3 日推。 */
const SHOWCASE_PASSAGE_ID = 'rd_308'

/** 固定的 10 题路线。题型被下架时自动跳过那一站。 */
function planShowcase(env: Env): Exercise[] {
  const { repo, registry, rng } = env
  const kanaId = (char: string) => repo.kanaByChar.get(char)?.id ?? ''
  const sushi = repo.kana.words.find((word) => word.surface === 'すし')
  const duelId = (a: string, b: string) => repo.kana.confusables.find((entry) => entry.members.includes(a) && entry.members.includes(b))?.id
  const trap = repo.skeleton.sentences.find((sentence) => sentence.ja === SHOWCASE_TRAP) ?? repo.skeleton.sentences.find((sentence) => sentence.kanji_only_trap_zh !== '')
  const negation = repo.pointById.has('sk_021') ? 'sk_021' : repo.moduleIds.skeleton[0]
  const friend = rng.pick(repo.vocab.items.filter((item) => SHOWCASE_FALSE_FRIENDS.includes(item.surface)))
  const passage =
    repo.passageById.get(SHOWCASE_PASSAGE_ID) ??
    repo.regularPassages.find((item) => item.level === 3 && item.genre === 'tweet' && item.restored_ja !== '' && item.modifier_fold_target.length > 0) ??
    repo.regularPassages[0]

  const stops: { id: string; target: string; stage: LadderStage; pin?: string }[] = [
    { id: 'kana_font_hunt', target: kanaId('た'), stage: 1 },
    { id: 'kana_confusable_duel', target: kanaId('シ'), stage: 2, pin: duelId('シ', 'ツ') },
    { id: 'kana_confusable_duel', target: kanaId('カ'), stage: 2, pin: duelId('カ', '力') },
    { id: 'kana_word_fill', target: kanaId('し'), stage: 2, pin: sushi?.id },
    { id: 'skeleton_contrast', target: negation, stage: 0 },
    { id: 'skeleton_evidence', target: negation, stage: 1 },
    { id: 'skeleton_trap_judge', target: trap?.skeleton_id ?? '', stage: 1, pin: trap?.id },
    { id: 'vocab_false_friend_trap', target: friend?.id ?? '', stage: 0 },
    { id: 'reading_guided', target: passage.id, stage: 0 },
    { id: 'reading_spot_check', target: passage.id, stage: 1 },
  ]
  const session = new Session(env)
  for (const stop of stops) {
    const generator = registry.get(stop.id)
    if (generator) session.addWith(generator, { id: stop.target, role: 'new' }, { phase: 'drill', stage: stop.stage, pin: stop.pin })
  }
  return session.exercises
}

// ---------------------------------------------------------------- 出关重考

/** 出关检验里同一题最多重考几次。 */
export const MAX_CHECKOUT_RETRIES = 2

/**
 * 出关检验答完一题后调用：答错就把这题插回队尾，最多重考 2 次；
 * 仍不稳则放行，parkedItemIds 交给 parkForWarmup 排进下次热身。
 */
export function applyCheckoutAnswer(plan: SessionPlan, exerciseId: string, correct: boolean): { plan: SessionPlan; parkedItemIds: string[] } {
  const exercise = plan.exercises.find((item) => item.id === exerciseId)
  if (!exercise || exercise.phase !== 'checkout' || correct) return { plan, parkedItemIds: [] }
  const attempt = (exercise.attempt ?? 0) + 1
  if (attempt > MAX_CHECKOUT_RETRIES) return { plan, parkedItemIds: exercise.itemIds }
  const id = `${exerciseId.replace(/~\d+$/, '')}~${attempt}`
  // 已经排过就不重复排（比如界面重复提交）。
  if (plan.exercises.some((item) => item.id === id)) return { plan, parkedItemIds: [] }
  // 换个顺序，免得只记住了位置。
  const rng = createRng(id)
  const retry: Exercise =
    exercise.kind === 'kana_romaji_input' ? { ...exercise, id, attempt, tiles: rng.shuffle(exercise.tiles) }
    : 'options' in exercise ? { ...exercise, id, attempt, options: rng.shuffle(exercise.options) }
    : { ...exercise, id, attempt }
  return { plan: { ...plan, exercises: [...plan.exercises, retry] }, parkedItemIds: [] }
}

// ---------------------------------------------------------------- 入口

const clampSize = (value: number) => Math.max(1, Math.min(30, Math.floor(value)))

function requireItems<T>(items: readonly T[] | undefined, message: string): readonly T[] {
  if (!items || items.length === 0) throw new Error(message)
  return items
}

/**
 * 纯函数：相同的 options、progress、preset 得到相同的会话。
 * 指定了不存在的组、批次、短文时抛错，而不是悄悄返回空会话。
 */
export function buildSessionPlan(
  options: SessionOptions,
  progress: UserProgressState,
  preset: CourseDesignPreset,
  deps: PlannerDeps = {},
): SessionPlan {
  const { repo = contentRepo, registry = defaultRegistry } = deps
  const seed = options.seed ?? `${options.mode}|${progress.completedSessions}|${progress.updatedAt}`
  const learned = learnedKanaOrder(progress, repo)
  const env: Env = {
    repo, registry, preset, progress,
    rng: createRng(seed),
    now: options.now,
    allowLocked: false,
    maxKanaOrder: Math.max(learned, 1),
    learnedOrder: learned,
    seenKana: knownKana(progress, repo),
  }
  /** 用户自己点进来的内容：假名没学全也给看。 */
  const chosen: Env = { ...env, allowLocked: true }
  const allKana = new Set(repo.kana.kana.filter(isTaughtKana).map((item) => item.char))
  const everything: Env = { ...chosen, maxKanaOrder: LAST_KANA_ORDER, learnedOrder: LAST_KANA_ORDER, seenKana: allKana }
  const size = clampSize(options.count ?? preset.sessionSize)
  let exercises: Exercise[]
  let titleZh: string
  let eggOrder = 0
  let eggKana = env.seenKana
  let isComeback = false

  switch (options.mode) {
    case 'recommended': {
      const away = progress.lastSessionAt === null ? 0 : daysBetween(progress.lastSessionAt, options.now)
      if (away > COMEBACK_DAYS) {
        const review = planReviewOnly(env, COMEBACK_SIZE)
        if (review.length > 0) {
          exercises = review
          titleZh = '欢迎回来，3 分钟热热身'
          isComeback = true
          break
        }
      }
      const lesson = nextLesson(progress, preset, repo)
      exercises = lesson ? planLesson(env, lesson) : planReviewOnly({ ...env, maxKanaOrder: LAST_KANA_ORDER }, size)
      titleZh = lesson?.titleZh ?? '保持手感'
      eggOrder = learned
      break
    }
    case 'kana_group': {
      const group = repo.groupById.get(options.groupId)
      if (!group) throw new Error(`没有这组假名：${options.groupId}`)
      const own = requireItems(repo.coreKanaByGroup.get(group.id), `假名组是空的：${group.id}`)
      const { ids, before } = kanaGroupTargets(env, group.id)
      const seen = new Set([...env.seenKana, ...before.flatMap((lesson) => lesson.itemIds.map((id) => repo.kanaById.get(id)?.char ?? ''))])
      const scoped = { ...env, maxKanaOrder: Math.max(learned, group.order_no), seenKana: seen }
      exercises = options.exerciseKind
        ? planSingleKind({ ...scoped, allowLocked: true, seenKana: new Set([...seen, ...own.map((item) => item.char)]) }, 'kana', own.map((item) => item.id), options.exerciseKind, size)
        : planKanaLesson(scoped, ids, 'kana')
      titleZh = group.title_zh
      eggOrder = group.order_no
      eggKana = seen
      break
    }
    case 'skeleton_group': {
      const points = requireItems(repo.pointsByGroup.get(options.groupNo), `没有这组骨架：${options.groupNo}`)
      const ids = points.map((point) => point.id)
      if (options.exerciseKind) exercises = planSingleKind(chosen, 'skeleton', ids, options.exerciseKind, size)
      else {
        const parts = chunkEvenly(ids, SKELETON_POINTS_PER_LESSON)
        const next = parts.find((part) => !part.every((id) => hasMet(progress, id) && levelOf(progress, id) !== 'unseen'))
        exercises = planSkeletonLesson(chosen, next ?? [...ids].sort(byWeakness(progress)).slice(0, SKELETON_POINTS_PER_LESSON), 'skeleton')
      }
      titleZh = points[0].group_title_zh
      break
    }
    case 'vocab_batch': {
      const pool = options.batchNo === undefined ? repo.vocab.items : repo.vocabByBatch.get(options.batchNo)
      const items = requireItems(
        pool?.filter((item) => (!options.category || item.category === options.category) && (!options.tier || vocabTierOf(item) === options.tier)),
        `没有符合条件的词：批次 ${options.batchNo ?? '全部'}`,
      )
      exercises = planVocabPractice(chosen, items.map((item) => item.id), size)
      titleZh = options.batchNo === undefined ? '词汇练习' : `词汇第 ${options.batchNo} 批`
      break
    }
    case 'reading_level': {
      const session = new Session(chosen)
      if (options.passageId !== undefined) {
        const passage = repo.regularPassages.find((item) => item.id === options.passageId)
        if (!passage) throw new Error(`没有这篇短文：${options.passageId}`)
        const target: Target = { id: passage.id, role: levelOf(progress, passage.id) === 'unseen' ? 'new' : 'practice' }
        for (const generator of registry.forPreset(preset, 'reading')) session.addWith(generator, target, { phase: generator.isExposure ? 'learn' : 'drill' })
        titleZh = passage.title_zh
      } else {
        const passages = requireItems(options.level === undefined ? repo.regularPassages : repo.passagesByLevel.get(options.level), `没有这一级短文：${options.level}`)
        for (const target of pickForPractice(chosen, passages.map((item) => item.id))) {
          if (session.exercises.length >= size) break
          addPassage(session, target)
        }
        titleZh = options.level === undefined ? '真日文阅读' : `真日文阅读 第 ${options.level} 级`
      }
      exercises = session.exercises
      break
    }
    case 'mixed_showcase':
      exercises = planShowcase(everything)
      titleZh = '3 分钟全景体验'
      break
    case 'exam':
      exercises = buildExam(options.examId, repo, registry, env.rng)
      titleZh = EXAMS[options.examId].titleZh
      break
    case 'weakness_drill':
      exercises = planWeaknessDrill(everything, weaknessTargets(options.examId, progress, repo))
      titleZh = '3 分钟补弱'
      break
    case 'baseline':
      exercises = buildBaselineExercises(repo, registry, env.rng)
      titleZh = '看看现在能读懂几句'
      break
  }

  const showEgg = options.mode !== 'exam' && options.mode !== 'weakness_drill' && options.mode !== 'baseline'
  return {
    id: `${preset.id}:${seed}`,
    mode: options.mode,
    presetId: preset.id,
    titleZh,
    exercises,
    easterEgg: showEgg ? buildRealJapaneseEgg(repo, eggOrder, env.rng, eggKana) : null,
    isComeback,
    gentleRestTipZh: gentleRestTip(progress, options.now),
  }
}

/** 当前站的课都学完、考试还没过时，返回该去考的那一场。 */
export function suggestedExam(progress: UserProgressState, preset: CourseDesignPreset, repo: ContentRepo = contentRepo) {
  const station = STATIONS[clearedStationCount(progress)]
  if (!station || isExamPassed(progress, station.examId)) return null
  const lessons = curriculumOf(repo).filter((lesson) => station.tracks.includes(lesson.track))
  return lessons.every((lesson) => isLessonDone(progress, lesson, preset.unlockNextGroupRatio)) ? station.examId : null
}
