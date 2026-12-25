import type { ReadingPassage } from '../../generated/content/types.ts'
import { contentRepo, isTaughtKana, type ContentRepo } from './contentRepo.ts'
import { isDeferredKana, STATIONS } from './curriculum.ts'
import { DAY_MS } from './days.ts'
import { buildSingleWordSprint, FONTS } from './generators/kanaGenerators.ts'
import { sentencesInScope } from './generators/skeletonGenerators.ts'
import { hasMet, levelOf, levelRank, parkForWarmup, refreshUnlocks } from './progress.ts'
import type { GeneratorRegistry } from './registry.ts'
import { EXAM_RESERVED_PASSAGE_IDS } from './reserved.ts'
import type { Rng } from './rng.ts'
import { kanaUnits } from './text.ts'
import type { ExamId, ExamPart, ExamRecord, Exercise, ExerciseKind, GeneratorContext, ItemProgress, UserProgressState } from './types.ts'

export { EXAM_RESERVED_PASSAGE_IDS }

export const RECHECK_AFTER_DAYS = 14
/** 易混二选一平均反应在这之内，发「条件反射」荣誉标。 */
export const REFLEX_BADGE_MS = 1000

interface ExamSpec {
  titleZh: string
  parts: { part: ExamPart; titleZh: string; count: number }[]
  /** 总正确率下限，0..1。 */
  passRatio: number
}

export const EXAMS: Record<ExamId, ExamSpec> = {
  exam_hiragana: {
    titleZh: '平假名脱盲考',
    parts: [
      { part: 'font', titleZh: '换了字体也认得', count: 10 },
      { part: 'confusable', titleZh: '长得像的字', count: 8 },
      { part: 'word', titleZh: '整个词读出来', count: 6 },
    ],
    passRatio: 0.9,
  },
  exam_kana_all: {
    titleZh: '假名总毕业考',
    parts: [
      { part: 'font', titleZh: '平假名、片假名混着认', count: 10 },
      { part: 'confusable', titleZh: '长得像的片假名和汉字', count: 8 },
      { part: 'decode', titleZh: '外来语猜意思', count: 6 },
      { part: 'word', titleZh: '整个词读出来', count: 4 },
    ],
    passRatio: 0.9,
  },
  exam_skeleton: {
    titleZh: '核心骨架过关考',
    parts: [
      { part: 'two_step', titleZh: '不被汉字骗', count: 11 },
      { part: 'colloquial', titleZh: '口语缩略和长修饰', count: 4 },
    ],
    passRatio: 0.85,
  },
  exam_reading: {
    titleZh: '真文裸读毕业考',
    parts: [{ part: 'passage', titleZh: '没见过的真文', count: 5 }],
    passRatio: 0.8,
  },
}

export const EXAM_IDS = STATIONS.map((station) => station.examId)

// ---------------------------------------------------------------- 组卷

/** 毕业卷只考这 5 篇，错误选项逐篇写好：都是读错关键那几个字时会得出的结论。 */
const READING_WRONG_ANSWERS: Record<string, [string, string]> = {
  rd_406: ['淘汰了，对方没有联系', '通过了，下周开始上班'],
  rd_409: ['下车了', '让座之后马上就下车了'],
  rd_410: ['有人提过，大家都知道', '提过，是侦探先说的'],
  rd_414: ['回来了一个', '全都平安回来了'],
  rd_418: ['修钟太贵，舍不得', '钟太旧，已经没人能修'],
}

interface ExamContext {
  repo: ContentRepo
  registry: GeneratorRegistry
  rng: Rng
  seenKana: ReadonlySet<string>
}

const allCoreKana = (repo: ContentRepo) => new Set(repo.kana.kana.filter(isTaughtKana).map((item) => item.char))
/** 假名考试只考假名主体，推迟到句子阶段的外来音不考。 */
const mainKana = (repo: ContentRepo) => new Set(repo.kana.kana.filter((item) => isTaughtKana(item) && !isDeferredKana(item)).map((item) => item.char))

function generatorContext({ repo, rng, seenKana }: ExamContext, targetId: string, patch: Partial<GeneratorContext> = {}): GeneratorContext {
  return { repo, rng, targetId, stage: 4, maxKanaOrder: 22, allowLocked: false, seenKana, used: new Set(), ...patch }
}

function make<K extends ExerciseKind>(ctx: ExamContext, kind: K, targetId: string, patch?: Partial<GeneratorContext>): Extract<Exercise, { kind: K }> | null {
  const exercise = ctx.registry.all.find((generator) => generator.kind === kind)?.generate(generatorContext(ctx, targetId, patch))
  return exercise?.kind === kind ? (exercise as Extract<Exercise, { kind: K }>) : null
}

/** 依次出题，直到凑够 count 道。 */
function take<T>(items: readonly T[], count: number, build: (item: T, index: number) => Exercise | null): Exercise[] {
  const picked: Exercise[] = []
  for (const item of items) {
    if (picked.length === count) break
    const exercise = build(item, picked.length)
    if (exercise) picked.push(exercise)
  }
  return picked
}

type Script = 'hiragana' | 'katakana'

function fontChoices(ctx: ExamContext, script: Script, count: number): Exercise[] {
  const single = (ctx.repo.kanaByScript.get(script) ?? []).filter((item) => isTaughtKana(item) && item.char.length === 1 && item.category !== 'sokuon' && item.category !== 'chouon')
  const fonts = ctx.rng.shuffle(FONTS)
  return take(ctx.rng.shuffle(single), count, (item, index) => {
    const exercise = make(ctx, 'kana_choice', item.id)
    return exercise && { ...exercise, font: fonts[index % fonts.length] }
  })
}

function duels(ctx: ExamContext, script: Script | 'kanji_lookalike', count: number): Exercise[] {
  return take(ctx.rng.shuffle(ctx.repo.kana.confusables.filter((entry) => entry.script === script)), count, (entry) => {
    const target = ctx.rng.pick(entry.members.flatMap((member) => ctx.repo.kanaByChar.get(member) ?? []).filter(isTaughtKana))
    return target ? make(ctx, 'kana_confusable_duel', target.id, { pin: entry.id }) : null
  })
}

function words(ctx: ExamContext, script: Script, count: number): Exercise[] {
  const pool = ctx.repo.kana.words.filter(
    (word) =>
      word.word_type !== 'kanji_kana' && ctx.repo.groupById.get(word.group_id)?.script === script &&
      kanaUnits(word.surface).length >= 2 && kanaUnits(word.surface).every((unit) => ctx.seenKana.has(unit.text)),
  )
  return take(ctx.rng.shuffle(pool.filter((word) => word.usage_tier === 'top')), count, (word) =>
    buildSingleWordSprint(generatorContext(ctx, ctx.repo.kanaByChar.get(kanaUnits(word.surface)[0].text)?.id ?? ''), word, pool),
  )
}

function decodes(ctx: ExamContext, count: number): Exercise[] {
  const common = (ctx.repo.vocabByTier.get('katakana_skill') ?? []).filter((item) => item.batch_no <= 5 && kanaUnits(item.surface).every((unit) => ctx.seenKana.has(unit.text)))
  return take(ctx.rng.shuffle(common), count, (item) => {
    const exercise = make(ctx, 'vocab_katakana_decode', item.id)
    return exercise && { ...exercise, soundHint: [] }
  })
}

/** 只用每个点留着没露过面的第 3 句，而且必须能两步判断。 */
function skeletonQuestions(ctx: ExamContext, pointIds: readonly string[], count: number, needsTrap: boolean): Exercise[] {
  return take(ctx.rng.shuffle(pointIds), count, (pointId) => {
    const [sentence] = sentencesInScope({ repo: ctx.repo, targetId: pointId, sentenceScope: 'holdout' })
    if (!sentence || (needsTrap && sentence.kanji_only_trap_zh === '')) return null
    const exercise = make(ctx, 'skeleton_evidence', pointId, { sentenceScope: 'holdout' })
    return exercise?.meaningStep ? exercise : null
  })
}

function readingQuestion(ctx: ExamContext, passage: ReadingPassage): Exercise | null {
  const exercise = make(ctx, 'reading_spot_check', passage.id)
  const wrong = READING_WRONG_ANSWERS[passage.id]
  if (!exercise || !wrong) return null
  const options = ctx.rng.shuffle([passage.check_answer_zh, ...wrong])
  // 考试不给译文，也没有口语还原。
  return { ...exercise, zh: '', meaningStep: { promptZh: passage.check_question_zh, options, correctIndex: options.indexOf(passage.check_answer_zh) } }
}

/** 全程没有提示和热身。前三场每次重抽，毕业卷固定 5 篇。 */
export function buildExam(examId: ExamId, repo: ContentRepo, registry: GeneratorRegistry, rng: Rng): Exercise[] {
  const ctx: ExamContext = { repo, registry, rng, seenKana: examId === 'exam_hiragana' || examId === 'exam_kana_all' ? mainKana(repo) : allCoreKana(repo) }
  const build = (): Partial<Record<ExamPart, Exercise[]>> => {
    switch (examId) {
      case 'exam_hiragana':
        return { font: fontChoices(ctx, 'hiragana', 10), confusable: duels(ctx, 'hiragana', 8), word: words(ctx, 'hiragana', 6) }
      case 'exam_kana_all':
        return {
          font: rng.shuffle([...fontChoices(ctx, 'hiragana', 4), ...fontChoices(ctx, 'katakana', 6)]),
          confusable: rng.shuffle([...duels(ctx, 'katakana', 5), ...duels(ctx, 'kanji_lookalike', 3)]),
          decode: decodes(ctx, 6),
          word: rng.shuffle([...words(ctx, 'hiragana', 2), ...words(ctx, 'katakana', 2)]),
        }
      case 'exam_skeleton': {
        const isColloquial = (id: string) => ['contraction', 'modifier'].includes(repo.pointById.get(id)?.category ?? '')
        const points = repo.moduleIds.skeleton
        return {
          two_step: skeletonQuestions(ctx, points.filter((id) => !isColloquial(id)), 11, true),
          colloquial: skeletonQuestions(ctx, points.filter(isColloquial), 4, false),
        }
      }
      case 'exam_reading':
        return { passage: EXAM_RESERVED_PASSAGE_IDS.flatMap((id) => readingQuestion(ctx, repo.passageById.get(id) as ReadingPassage) ?? []) }
    }
  }
  const built = build()
  return EXAMS[examId].parts
    .flatMap(({ part }) => (built[part] ?? []).map((exercise): Exercise => ({ ...exercise, phase: 'exam', role: 'practice', examPart: part })))
    .map((exercise, index) => ({ ...exercise, id: `${index + 1}:${exercise.id}` }))
}

// ---------------------------------------------------------------- 学前学后对比

/** 汉字直觉必然看反的 3 句，学之前和学之后各答一次。首页示范过的那句（sk_021_2）不能进来，否则「学之前」就不算数了。 */
export const BASELINE_SENTENCE_IDS = ['sk_002_2', 'sk_052_2', 'sk_042_2']

export function buildBaselineExercises(repo: ContentRepo, registry: GeneratorRegistry, rng: Rng): Exercise[] {
  const ctx: ExamContext = { repo, registry, rng, seenKana: allCoreKana(repo) }
  return BASELINE_SENTENCE_IDS.flatMap((id, index) => {
    const exercise = make(ctx, 'skeleton_evidence', repo.sentenceById.get(id)?.skeleton_id ?? '', { pin: id })
    return exercise ? [{ ...exercise, id: `${index + 1}:${exercise.id}`, phase: 'exam' as const }] : []
  })
}

// ---------------------------------------------------------------- 评卷

export interface ExamResult {
  exerciseId: string
  part: ExamPart
  itemIds: string[]
  /** 两步题要意思和证据都对才算对。 */
  correct: boolean
  rtMs: number | null
}

/** 两步题传 meaningCorrect 和 evidenceCorrect；其余题传 correct。 */
export function toExamResult(
  exercise: Exercise,
  answer: { correct: boolean; rtMs?: number } | { meaningCorrect: boolean; evidenceCorrect: boolean; rtMs?: number },
): ExamResult {
  if (!exercise.examPart) throw new Error(`这道题不属于考试：${exercise.id}`)
  return {
    exerciseId: exercise.id,
    part: exercise.examPart,
    itemIds: exercise.itemIds,
    correct: 'correct' in answer ? answer.correct : answer.meaningCorrect && answer.evidenceCorrect,
    rtMs: answer.rtMs ?? null,
  }
}

export interface ExamSubMetric {
  part: ExamPart
  titleZh: string
  correct: number
  total: number
  percent: number
}

export interface ExamEvaluation {
  examId: ExamId
  passed: boolean
  /** 0..100，向下取整，不会把没过线的分数显示成过线。 */
  scorePercent: number
  subMetrics: ExamSubMetric[]
  /** 易混二选一答对题的平均反应；没有计时则为 null。 */
  confusableAvgRtMs: number | null
  reflexBadge: boolean
  weakItemIds: string[]
  weakSummaryZh: string
  evaluatedAt: number
}

const percentOf = (correct: number, total: number) => (total === 0 ? 0 : Math.floor((correct / total) * 100 + 1e-9))

function describeWeak(id: string, repo: ContentRepo): string {
  return repo.kanaById.get(id)?.char ?? repo.pointById.get(id)?.pattern ?? repo.vocabById.get(id)?.surface ?? (repo.passageById.has(id) ? `《${repo.passageById.get(id)?.title_zh}》` : '')
}

/** 同一题重复提交只认第一次；没答的题按错算。 */
export function evaluateExamResult(examId: ExamId, results: readonly ExamResult[], now: number, repo: ContentRepo = contentRepo): ExamEvaluation {
  const spec = EXAMS[examId]
  const answers = [...results.reduce((map, item) => (map.has(item.exerciseId) ? map : map.set(item.exerciseId, item)), new Map<string, ExamResult>()).values()]
  const subMetrics = spec.parts.map(({ part, titleZh, count }): ExamSubMetric => {
    const correct = Math.min(count, answers.filter((item) => item.part === part && item.correct).length)
    return { part, titleZh, correct, total: count, percent: percentOf(correct, count) }
  })
  const correct = subMetrics.reduce((sum, item) => sum + item.correct, 0)
  const total = subMetrics.reduce((sum, item) => sum + item.total, 0)
  const confusable = subMetrics.find((item) => item.part === 'confusable')
  const confusableWrong = confusable ? confusable.total - confusable.correct : 0
  const confusableOk = examId === 'exam_hiragana' ? confusableWrong <= 1 : examId === 'exam_kana_all' ? (confusable?.percent ?? 0) >= 85 : true
  const passed = correct / total >= spec.passRatio && confusableOk

  const timed = answers.flatMap((item) => (item.part === 'confusable' && item.correct && item.rtMs !== null ? [item.rtMs] : []))
  const confusableAvgRtMs = timed.length === 0 ? null : Math.round(timed.reduce((sum, value) => sum + value, 0) / timed.length)
  // 乱点也能很快，所以必须同时答得准。
  const reflexBadge = examId === 'exam_hiragana' && confusableWrong <= 1 && confusableAvgRtMs !== null && confusableAvgRtMs <= REFLEX_BADGE_MS

  const wrong = answers.filter((item) => !item.correct)
  // 单字题错得最确定，排在整词题前面。
  const weakItemIds = [...new Set([...wrong].sort((a, b) => a.itemIds.length - b.itemIds.length).flatMap((item) => item.itemIds))]
  const weakParts = subMetrics.filter((item) => item.correct < item.total).map((item) => `${item.titleZh}（错 ${item.total - item.correct} 题）`)
  const names = weakItemIds.slice(0, 5).map((id) => describeWeak(id, repo)).filter(Boolean)
  const weakSummaryZh = weakParts.length === 0 ? '全部答对，没有薄弱项。' : `主要丢在：${weakParts.join('、')}${names.length > 0 ? `。先补这几个：${names.join('、')}` : ''}。`
  return { examId, passed, scorePercent: percentOf(correct, total), subMetrics, confusableAvgRtMs, reflexBadge, weakItemIds, weakSummaryZh, evaluatedAt: now }
}

/** 考过、隔 14 天复查也过：这一站里学过的内容都算稳了。 */
function solidifyStation(progress: UserProgressState, examId: ExamId, repo: ContentRepo): Record<string, ItemProgress> {
  const inStation = (item: ItemProgress) => {
    const script = repo.kanaById.get(item.id)?.script
    switch (examId) {
      case 'exam_hiragana': return script === 'hiragana'
      case 'exam_kana_all': return item.module === 'kana'
      case 'exam_skeleton': return item.module === 'skeleton'
      case 'exam_reading': return item.module === 'reading'
    }
  }
  return Object.fromEntries(Object.entries(progress.items).map(([id, item]) => [id, inStation(item) && item.level !== 'unseen' ? { ...item, level: 'solid' as const } : item]))
}

/**
 * 把考试结果写进进度。考过即达标，可以直接跳到下一站（前面的站一并算过）；
 * 没过不拦路，记下薄弱项，用 weakness_drill 补。
 */
export function applyExamOutcome(progress: UserProgressState, examId: ExamId, evaluation: ExamEvaluation, now: number, repo: ContentRepo = contentRepo): UserProgressState {
  const before = progress.exams[examId]
  const isRecheckPass = evaluation.passed && before?.passed === true && before.recheckDueAt !== null && now >= before.recheckDueAt
  const passed = evaluation.passed || (before?.passed ?? false)
  const record: ExamRecord = {
    passed,
    passedAt: before?.passedAt ?? (evaluation.passed ? now : null),
    // 复查日只在第一次考过时定下，提前重考不会往后推。
    recheckDueAt: isRecheckPass ? null : before?.passed ? before.recheckDueAt : evaluation.passed ? now + RECHECK_AFTER_DAYS * DAY_MS : null,
    recheckPassedAt: before?.recheckPassedAt ?? (isRecheckPass ? now : null),
    bestScore: Math.max(before?.bestScore ?? 0, evaluation.scorePercent),
    lastScore: evaluation.scorePercent,
    attempts: (before?.attempts ?? 0) + 1,
    lastAttemptAt: now,
    weakItemIds: evaluation.weakItemIds,
    drilledAt: before?.drilledAt ?? null,
    reflexBadge: (before?.reflexBadge ?? false) || evaluation.reflexBadge,
  }
  const next: UserProgressState = {
    ...progress,
    items: isRecheckPass ? solidifyStation(progress, examId, repo) : progress.items,
    exams: { ...progress.exams, [examId]: record },
    updatedAt: now,
  }
  const reviewable = evaluation.weakItemIds.filter((id) => hasMet(next, id) && !EXAM_RESERVED_PASSAGE_IDS.includes(id))
  return refreshUnlocks(parkForWarmup(next, reviewable), { repo })
}

/** 补弱特训练哪些：考试错的；毕业卷的短文不能再露面，换成同级同体裁的另一篇。 */
export function weaknessTargets(examId: ExamId, progress: UserProgressState, repo: ContentRepo = contentRepo): string[] {
  const weak = progress.exams[examId]?.weakItemIds ?? []
  if (examId === 'exam_reading') {
    const byWeakness = (a: ReadingPassage, b: ReadingPassage) => levelRank(levelOf(progress, a.id)) - levelRank(levelOf(progress, b.id))
    const picked = weak.flatMap((id) => {
      const passage = repo.passageById.get(id)
      return repo.regularPassages.filter((item) => item.genre === passage?.genre && item.level >= 3).sort((a, b) => b.level - a.level || byWeakness(a, b)).slice(0, 2).map((item) => item.id)
    })
    if (picked.length > 0) return [...new Set(picked)].slice(0, 4)
    return [...repo.regularPassages].filter((item) => item.level >= 3).sort(byWeakness).slice(0, 3).map((item) => item.id)
  }
  if (weak.length > 0) return weak
  // 全对或还没考过：挑这一站最不稳的。
  const module = examId === 'exam_skeleton' ? 'skeleton' : 'kana'
  return repo.moduleIds[module]
    .filter((id) => examId !== 'exam_hiragana' || repo.kanaById.get(id)?.script === 'hiragana')
    .sort((a, b) => levelRank(levelOf(progress, a)) - levelRank(levelOf(progress, b)))
    .slice(0, 6)
}
