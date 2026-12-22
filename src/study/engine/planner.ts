import { contentRepo, type ContentRepo } from './contentRepo.ts'
import { buildRealJapaneseEgg } from './generators/kanaGenerators.ts'
import { isDue, LAST_KANA_ORDER, learnedKanaOrder, levelOf, levelRank, stageOf } from './progress.ts'
import { defaultRegistry, type GeneratorRegistry } from './registry.ts'
import { createRng, type Rng } from './rng.ts'
import type {
  CourseDesignPreset,
  Exercise,
  ExerciseGenerator,
  ExerciseKind,
  ExerciseRole,
  LadderStage,
  SessionOptions,
  SessionPlan,
  StudyModule,
  UserProgressState,
} from './types.ts'

export { computeDashboardStats } from './dashboard.ts'
export { applyExerciseResult } from './progress.ts'

const MODULES: readonly StudyModule[] = ['kana', 'skeleton', 'vocab', 'reading']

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
}

interface Target {
  id: string
  role: ExerciseRole
}

/** 会话构建过程中的状态：已用素材、各题型次数、每个学习项已经做到多难。 */
class Session {
  readonly exercises: Exercise[] = []
  private readonly env: Env
  private used = new Set<string>()
  private readonly kindCount = new Map<string, number>()
  private readonly reachedStage = new Map<string, number>()

  constructor(env: Env) {
    this.env = env
  }

  /** 按契合度排序的候选题型：同一学习项在一节课里只会越来越难。 */
  private candidates(module: StudyModule, stage: LadderStage, targetId: string): ExerciseGenerator[] {
    const floor = this.reachedStage.get(targetId) ?? 0
    const cost = (generator: ExerciseGenerator) => (this.kindCount.get(generator.id) ?? 0) - generator.minStage * 1.5
    return this.env.registry
      .forPreset(this.env.preset, module)
      .filter((generator) => generator.minStage <= stage && generator.maxStage >= stage && generator.minStage >= floor)
      .sort((a, b) => cost(a) - cost(b))
  }

  /** 忘掉已用素材，只在单项练习要重复同一批内容时用。 */
  allowRepeats() {
    this.used = new Set()
  }

  addWith(generator: ExerciseGenerator, target: Target, stage: LadderStage, pin?: string): boolean {
    const { repo, rng, maxKanaOrder, allowLocked } = this.env
    const exercise = generator.generate({ repo, rng, targetId: target.id, stage, maxKanaOrder, allowLocked, used: this.used, pin })
    if (!exercise) return false
    this.used.add(`${exercise.kind}:${exercise.contentKey}`)
    this.kindCount.set(generator.id, (this.kindCount.get(generator.id) ?? 0) + 1)
    this.reachedStage.set(target.id, generator.minStage)
    this.exercises.push({ ...exercise, id: `${this.exercises.length + 1}:${exercise.id}`, role: target.role })
    return true
  }

  add(module: StudyModule, target: Target, stage: LadderStage): boolean {
    return this.candidates(module, stage, target.id).some((generator) => this.addWith(generator, target, stage))
  }

  /**
   * 给一批学习项出 slots 道题。
   * waves：所有项先过一遍简单的，再一起升难度；perItem：做完一项再做下一项（短文先读后查）。
   */
  addBlock(module: StudyModule, targets: readonly Target[], slots: number, order: 'waves' | 'perItem', maxRounds = 3) {
    const limit = this.exercises.length + slots
    const start = new Map(targets.map((target) => [target.id, stageOf(this.env.progress.items[target.id])]))
    const attempt = (target: Target, round: number) => {
      if (this.exercises.length >= limit) return
      const base = start.get(target.id) ?? 0
      this.add(module, target, Math.min(4, base + round) as LadderStage)
    }
    if (order === 'perItem') for (const target of targets) for (let round = 0; round < 2; round += 1) attempt(target, round)
    else for (let round = 0; round < maxRounds; round += 1) for (const target of targets) attempt(target, round)
  }
}

// ---------------------------------------------------------------- 选学习项

const byWeakness = (progress: UserProgressState) => (a: string, b: string) => {
  const [x, y] = [progress.items[a], progress.items[b]]
  return levelRank(levelOf(progress, a)) - levelRank(levelOf(progress, b)) || (x?.lastSeenAt ?? 0) - (y?.lastSeenAt ?? 0)
}

/** 在用户指定的范围里挑：少量到期的 → 新的（有上限）→ 最不稳的。 */
function selectWithin(env: Env, module: StudyModule, ids: readonly string[], size: number): Target[] {
  const { progress, preset, now } = env
  const seen = ids.filter((id) => levelOf(progress, id) !== 'unseen').sort(byWeakness(progress))
  const due = seen.filter((id) => isDue(progress.items[id], now)).slice(0, reviewCap(preset, size))
  const fresh = ids.filter((id) => levelOf(progress, id) === 'unseen').slice(0, preset.maxNewItems[module])
  const rest = seen.filter((id) => !due.includes(id))
  return [
    ...due.map((id): Target => ({ id, role: 'review' })),
    ...fresh.map((id): Target => ({ id, role: 'new' })),
    ...rest.map((id): Target => ({ id, role: 'practice' })),
  ]
}

const reviewCap = (preset: CourseDesignPreset, size: number) => Math.min(preset.review.maxCount, Math.floor(size * preset.review.maxRatio))

/** 对方也学过、现在容易搞混的假名。 */
function isActivelyConfusable(env: Env, id: string): boolean {
  const char = env.repo.kanaById.get(id)?.char
  return (env.repo.confusablesByChar.get(char ?? '') ?? []).some((entry) => env.repo.groupOrder(entry.unlock_group_id) <= env.maxKanaOrder)
}

/** 假名都学过、现在就能推的内容；假名则是已开放的各组。 */
function availableIds(env: Env, module: StudyModule): string[] {
  const { repo, progress, learnedOrder } = env
  const readable = (groupId: string) => repo.groupOrder(groupId) <= learnedOrder
  switch (module) {
    case 'kana':
      return repo.moduleIds.kana.filter((id) => repo.groupOrder(repo.kanaById.get(id)?.group_id ?? '') <= progress.unlockedKanaGroupOrder)
    case 'skeleton':
      return repo.moduleIds.skeleton.filter((id) => (repo.sentencesByPoint.get(id) ?? []).some((sentence) => readable(sentence.min_kana_group_id)))
    case 'vocab': {
      // 只看最早没学完的一批和下一批，免得因为假名简单就先推冷门词。
      const batch = repo.vocab.items.reduce((min, item) => (levelOf(progress, item.id) === 'unseen' ? Math.min(min, item.batch_no) : min), Number.POSITIVE_INFINITY)
      return repo.vocab.items
        .filter((item) => readable(item.min_kana_group_id) && (item.batch_no <= batch + 1 || levelOf(progress, item.id) !== 'unseen'))
        .map((item) => item.id)
    }
    case 'reading':
      return repo.reading.passages.filter((passage) => readable(passage.min_kana_group_id)).map((passage) => passage.id)
  }
}

/** 眼下正在学的一组（假名、骨架）。里面还没学稳的内容属于「接着练」，不算复习。 */
function currentUnitIds(env: Env, module: StudyModule): string[] {
  const { repo, progress } = env
  if (module === 'kana') {
    const group = repo.kana.groups.find((entry) => entry.order_no === progress.unlockedKanaGroupOrder)
    return (repo.coreKanaByGroup.get(group?.id ?? '') ?? []).map((item) => item.id)
  }
  if (module === 'skeleton') {
    const available = availableIds(env, 'skeleton')
    const unsteady = available.find((id) => levelRank(levelOf(progress, id)) < 2)
    const groupNo = repo.pointById.get(unsteady ?? '')?.group_no
    return available.filter((id) => repo.pointById.get(id)?.group_no === groupNo)
  }
  return []
}

/** 名额少时轮流照顾：假名在前，其余三块按节数轮换。 */
function modulePriority(progress: UserProgressState): StudyModule[] {
  const others: StudyModule[] = ['skeleton', 'vocab', 'reading']
  const shift = progress.completedSessions % others.length
  return ['kana', ...others.slice(shift), ...others.slice(0, shift)]
}

/** 到期的内容：每个模块内易混项优先，其次不稳的、拖得久的；模块之间轮流取，谁也不会一直排不上。 */
function dueReviews(env: Env): { module: StudyModule; id: string }[] {
  const { progress, now, repo } = env
  const current = new Set([...currentUnitIds(env, 'kana'), ...currentUnitIds(env, 'skeleton')].filter((id) => levelOf(progress, id) === 'learning'))
  const sorted = Object.values(progress.items)
    .filter((item) => isDue(item, now) && repo.moduleById.has(item.id) && !current.has(item.id))
    .map((item) => ({ item, confusable: item.module === 'kana' && isActivelyConfusable(env, item.id) }))
    .sort(
      (a, b) =>
        Number(b.confusable) - Number(a.confusable) ||
        levelRank(a.item.level) - levelRank(b.item.level) ||
        (a.item.nextDueAt ?? 0) - (b.item.nextDueAt ?? 0),
    )
    .map(({ item }) => ({ module: item.module, id: item.id }))
  const queues = modulePriority(progress).map((module) => sorted.filter((item) => item.module === module))
  const longest = Math.max(...queues.map((queue) => queue.length))
  return Array.from({ length: longest }, (_, index) => queues.flatMap((queue) => queue.slice(index, index + 1))).flat()
}

/** 同时在学的骨架不超过这个数，先学稳再开新的。 */
const MAX_LEARNING_POINTS = 4

/** 推荐模式里某模块可推进的内容：新内容，加上还没学稳的。 */
function advanceTargets(env: Env, module: StudyModule, slots: number, reviewed: ReadonlySet<string>): Target[] {
  const { progress, preset, now } = env
  const current = currentUnitIds(env, module)
  const ids = availableIds(env, module).filter((id) => !reviewed.has(id))
  // 一个新的假名、骨架要占好几道题，词和短文各占一两道。
  const perItem = module === 'vocab' ? 1 : 2.5
  let newCap = Math.min(preset.maxNewItems[module], Math.ceil(slots / perItem))
  if (module === 'skeleton') newCap = Math.max(0, Math.min(newCap, MAX_LEARNING_POINTS - current.filter((id) => levelOf(progress, id) === 'learning').length))
  const freshPool = module === 'skeleton' ? ids.filter((id) => current.includes(id)) : ids
  const fresh = freshPool.filter((id) => levelOf(progress, id) === 'unseen').slice(0, newCap)
  // 到期却没排进复习名额的不偷偷塞进来，除非属于正在学的这一组。
  const unsteady = ids
    .filter((id) => levelOf(progress, id) !== 'unseen')
    .filter((id) => !isDue(progress.items[id], now) || (current.includes(id) && levelOf(progress, id) === 'learning'))
    .sort(byWeakness(progress))
  return [...fresh.map((id): Target => ({ id, role: 'new' })), ...unsteady.map((id): Target => ({ id, role: 'practice' }))]
}

// ---------------------------------------------------------------- 各模式

function planRecommended(env: Env, size: number): Exercise[] {
  const { preset, progress } = env
  const due = dueReviews(env).slice(0, reviewCap(preset, size))
  const reviewed = new Set(due.map((item) => item.id))

  /** 给定名额，重新排一遍；返回每个模块实际用掉多少。 */
  const build = (slots: Record<StudyModule, number>) => {
    const session = new Session(env)
    for (const item of due) session.add(item.module, { id: item.id, role: 'review' }, stageOf(progress.items[item.id]))
    const reviewCount = session.exercises.length
    const filled = {} as Record<StudyModule, number>
    for (const module of MODULES) {
      const before = session.exercises.length
      session.addBlock(module, advanceTargets(env, module, slots[module], reviewed), slots[module], module === 'reading' ? 'perItem' : 'waves')
      filled[module] = session.exercises.length - before
    }
    return { session, filled, reviewCount }
  }

  // 假名还没学完时先保假名；学完后只留一道保温，名额让给其他三块。
  const kanaDone = env.repo.moduleIds.kana.every((id) => levelOf(progress, id) !== 'unseen')
  const [kana, ...others] = modulePriority(progress)
  const priority: StudyModule[] = kanaDone ? [...others, kana] : [kana, ...others]
  let room = size - due.length
  const slots: Record<StudyModule, number> = { kana: 0, skeleton: 0, vocab: 0, reading: 0 }
  for (const module of priority) {
    slots[module] = Math.min(module === 'kana' && kanaDone ? 1 : preset.slots[module], room)
    room -= slots[module]
  }

  let result = build(slots)
  // 有的模块暂时没内容（比如还没学到能读短文的假名），名额让给其他模块。
  for (const module of priority) {
    const missing = size - result.session.exercises.length
    if (missing <= 0) break
    if (result.filled[module] < slots[module]) continue
    slots[module] += missing
    result = build(slots)
  }
  return result.session.exercises
}

function planScoped(env: Env, module: StudyModule, ids: readonly string[], size: number, order: 'waves' | 'perItem'): Exercise[] {
  const session = new Session(env)
  // 骨架一次讲 3 个点，假名一次 4 个新字；多出来的排在后面补位。
  const targets = selectWithin(env, module, ids, size)
  session.addBlock(module, targets.slice(0, module === 'skeleton' ? Math.max(3, Math.ceil(size / 3)) : size), size, order)
  if (session.exercises.length < size) session.addBlock(module, targets, size - session.exercises.length, order)
  return session.exercises
}

/** 只练某一种题型：忽略阶段限制，内容不够就换素材再来一轮。 */
function planSingleKind(env: Env, module: StudyModule, ids: readonly string[], kind: ExerciseKind, size: number): Exercise[] {
  const generator = env.registry.byModule(module).find((item) => item.kind === kind)
  if (!generator) throw new Error(`${module} 没有题型 ${kind}`)
  const session = new Session(env)
  const targets = selectWithin(env, module, ids, size)
  const known = new Set(targets.map((target) => target.id))
  const all = [...targets, ...ids.filter((id) => !known.has(id)).map((id): Target => ({ id, role: 'new' }))]
  let idlePasses = 0
  while (session.exercises.length < size && idlePasses < 2) {
    const before = session.exercises.length
    for (const target of all) {
      if (session.exercises.length >= size) break
      session.addWith(generator, target, stageOf(env.progress.items[target.id]))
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

/** 全景体验：固定的 10 题路线。题型被下架时自动跳过那一站。 */
function planShowcase(env: Env): Exercise[] {
  const { repo, registry, rng } = env
  const kanaId = (char: string) => repo.kanaByChar.get(char)?.id ?? ''
  const sushi = repo.kana.words.find((word) => word.surface === 'すし')
  const duelId = (a: string, b: string) => repo.kana.confusables.find((entry) => entry.members.includes(a) && entry.members.includes(b))?.id
  const pointOf = (sentenceId: string | undefined) => repo.sentenceById.get(sentenceId ?? '')?.skeleton_id ?? ''
  const trapSentence = repo.skeleton.sentences.find((sentence) => sentence.ja === '魚は猫に食べられた。') ?? repo.skeleton.sentences.find((sentence) => sentence.kanji_only_trap_zh !== '')
  const negation = repo.pointById.has('sk_021') ? 'sk_021' : repo.moduleIds.skeleton[0]
  const friend = rng.pick((repo.vocabByCategory.get('kanji_false_friend') ?? []).filter((item) => item.batch_no <= 3))
  const passage =
    repo.reading.passages.find((item) => item.level >= 3 && item.modifier_fold_target.length > 0 && item.ja.split('／').length <= 3 && item.ja.length <= 60) ??
    repo.reading.passages[0]

  const stops: { id: string; target: string; stage: LadderStage; pin?: string }[] = [
    { id: 'kana_font_hunt', target: kanaId('た'), stage: 1 },
    { id: 'kana_confusable_duel', target: kanaId('シ'), stage: 2, pin: duelId('シ', 'ツ') },
    { id: 'kana_confusable_duel', target: kanaId('カ'), stage: 2, pin: duelId('カ', '力') },
    { id: 'kana_word_fill', target: kanaId('し'), stage: 2, pin: sushi?.id },
    { id: 'skeleton_contrast', target: negation, stage: 0 },
    { id: 'skeleton_evidence', target: negation, stage: 1 },
    { id: 'skeleton_trap_judge', target: pointOf(trapSentence?.id), stage: 1, pin: trapSentence?.id },
    { id: 'vocab_false_friend_trap', target: friend?.id ?? '', stage: 0 },
    { id: 'reading_guided', target: passage.id, stage: 0 },
    { id: 'reading_spot_check', target: passage.id, stage: 1 },
  ]
  const session = new Session(env)
  for (const stop of stops) {
    const generator = registry.get(stop.id)
    if (generator) session.addWith(generator, { id: stop.target, role: 'new' }, stop.stage, stop.pin)
  }
  return session.exercises
}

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
    allowLocked: options.mode !== 'recommended',
    maxKanaOrder: Math.max(learned, 1),
    learnedOrder: learned,
  }
  const size = clampSize(options.count ?? preset.sessionSize)
  let exercises: Exercise[]
  let titleZh: string
  let eggOrder = 0

  switch (options.mode) {
    case 'recommended':
      exercises = planRecommended(env, size)
      titleZh = '今天的学习'
      eggOrder = learned
      break
    case 'kana_group': {
      const group = repo.groupById.get(options.groupId)
      if (!group) throw new Error(`没有这组假名：${options.groupId}`)
      const ids = requireItems(repo.coreKanaByGroup.get(group.id), `假名组是空的：${group.id}`).map((item) => item.id)
      const scoped = { ...env, maxKanaOrder: Math.max(learned, group.order_no) }
      exercises = options.exerciseKind ? planSingleKind(scoped, 'kana', ids, options.exerciseKind, size) : planScoped(scoped, 'kana', ids, size, 'waves')
      titleZh = group.title_zh
      eggOrder = group.order_no
      break
    }
    case 'skeleton_group': {
      const points = requireItems(repo.pointsByGroup.get(options.groupNo), `没有这组骨架：${options.groupNo}`)
      const ids = points.map((point) => point.id)
      exercises = options.exerciseKind ? planSingleKind(env, 'skeleton', ids, options.exerciseKind, size) : planScoped(env, 'skeleton', ids, size, 'waves')
      titleZh = points[0].group_title_zh
      break
    }
    case 'vocab_batch': {
      const pool = options.batchNo === undefined ? repo.vocab.items : repo.vocabByBatch.get(options.batchNo)
      const items = requireItems(pool?.filter((item) => !options.category || item.category === options.category), `没有符合条件的词：批次 ${options.batchNo ?? '全部'}`)
      exercises = planScoped(env, 'vocab', items.map((item) => item.id), size, 'waves')
      titleZh = options.batchNo === undefined ? '词汇练习' : `词汇第 ${options.batchNo} 批`
      break
    }
    case 'reading_level': {
      if (options.passageId !== undefined) {
        const passage = repo.passageById.get(options.passageId)
        if (!passage) throw new Error(`没有这篇短文：${options.passageId}`)
        const session = new Session(env)
        const target: Target = { id: passage.id, role: levelOf(progress, passage.id) === 'unseen' ? 'new' : 'practice' }
        for (const generator of registry.forPreset(preset, 'reading')) session.addWith(generator, target, stageOf(progress.items[passage.id]))
        exercises = session.exercises
        titleZh = passage.title_zh
      } else {
        const passages = options.level === undefined ? repo.reading.passages : repo.passagesByLevel.get(options.level)
        exercises = planScoped(env, 'reading', requireItems(passages, `没有这一级短文：${options.level}`).map((item) => item.id), size, 'perItem')
        titleZh = options.level === undefined ? '真日文阅读' : `真日文阅读 第 ${options.level} 级`
      }
      break
    }
    case 'mixed_showcase':
      exercises = planShowcase({ ...env, maxKanaOrder: LAST_KANA_ORDER })
      titleZh = '3 分钟全景体验'
      break
  }

  return {
    id: `${preset.id}:${seed}`,
    mode: options.mode,
    presetId: preset.id,
    titleZh,
    exercises,
    easterEgg: buildRealJapaneseEgg(repo, eggOrder, env.rng),
  }
}
