import type {
  KanaScript,
  KanaWordType,
  ReadingGenre,
  ReadingLevel,
  SkeletonCategory,
  VocabCategory,
} from '../../generated/content/types.ts'
import type { ContentRepo } from './contentRepo.ts'
import type { Rng } from './rng.ts'

// ---------------------------------------------------------------- 进度

export type StudyModule = 'kana' | 'skeleton' | 'vocab' | 'reading'
/**
 * unseen：没答对过；seen_today：今天认过；next_day：隔天还认得（≥2 个自然日无提示答对）；
 * solid：稳了（≥3 个自然日、头尾至少隔两周、且无提示通过硬证据题，或阶段考试加 14 天后的复查都通过）。
 */
export type MasteryLevel = 'unseen' | 'seen_today' | 'next_day' | 'solid'
/** 课内处于哪一步，界面据此显示。 */
export type ExercisePhase = 'warmup' | 'learn' | 'drill' | 'checkout' | 'read' | 'exam'
export type ExamId = 'exam_hiragana' | 'exam_kana_all' | 'exam_skeleton' | 'exam_reading'
export type ExamPart = 'font' | 'confusable' | 'word' | 'decode' | 'two_step' | 'colloquial' | 'passage'
/** core：必学；katakana_skill：练拼读猜意，答错才复习；on_demand：按需查阅，不主动推。 */
export type VocabTier = 'core' | 'katakana_skill' | 'on_demand'

/** 时间一律是毫秒时间戳，由调用方传入，引擎自己不看钟。 */
export interface ItemProgress {
  id: string
  module: StudyModule
  level: MasteryLevel
  seenCount: number
  correctCount: number
  wrongCount: number
  /** 无提示答对过的自然日（YYYY-MM-DD，升序不重复）。答错降级时只留最近几天。 */
  distinctDays: string[]
  /** 连续「无提示答对」的次数。 */
  streak: number
  /** 近期加权平均反应时；还没计过时为 null。 */
  avgRtMs: number | null
  hintCount: number
  lastSeenAt: number | null
  nextDueAt: number | null
  /** 最近一次状态下，是否无提示通过过硬证据题；答错会清掉。 */
  hardEvidencePassed: boolean
}

export interface ExamRecord {
  /** 考过一次就一直为 true，复查没过也不收回。 */
  passed: boolean
  passedAt: number | null
  /** 首次考过的 14 天后；复查通过后为 null。 */
  recheckDueAt: number | null
  recheckPassedAt: number | null
  /** 0..100 */
  bestScore: number
  lastScore: number
  attempts: number
  lastAttemptAt: number
  /** 最近一次考试暴露的薄弱项。 */
  weakItemIds: string[]
  /** 最近一次做完补弱特训的时间。 */
  drilledAt: number | null
  reflexBadge: boolean
}

export interface BaselineAnswer {
  sentenceId: string
  correct: boolean
  answeredAt: number
}

export interface UserProgressState {
  version: 2
  /** 没有记录的 id 等同于 unseen。 */
  items: Record<string, ItemProgress>
  completedSessions: number
  totalStudySeconds: number
  /** 本地日期 YYYY-MM-DD；还没完成过任何一课时为空串。 */
  todayDate: string
  /** todayDate 这天完成了几课。 */
  todaySessionsCount: number
  lastSessionAt: number | null
  /** 上次巩固课之后，学了几节新课；满 5 节就插一次巩固课。 */
  newLessonsSinceReview: number
  /** 出关检验始终没过的项，下次复习最先出现。 */
  priorityWarmupIds: string[]
  exams: Partial<Record<ExamId, ExamRecord>>
  /** 同样 3 句话，学之前和学之后各答一次。 */
  baselineAnswers: { before: BaselineAnswer[]; after: BaselineAnswer[] }
  /** 已开放到第几组假名（1..22）。 */
  unlockedKanaGroupOrder: number
  activePresetId: string
  updatedAt: number
}

// ---------------------------------------------------------------- 难度阶梯

/** 0 初见；1 刚学完；2 单个认熟；3 主动回想；4 提速与保持。由掌握度推出，不单独存。 */
export type LadderStage = 0 | 1 | 2 | 3 | 4

// ---------------------------------------------------------------- 题目

export interface TextSegment {
  index: number
  text: string
  start: number
  end: number
  /** 标点和换行不可点。 */
  clickable: boolean
  lineBreak: boolean
}

export interface ChoiceOption {
  id: string
  text: string
}

/** review：到期复习；new：今天的新内容；practice：还没学稳、接着练。 */
export type ExerciseRole = 'review' | 'new' | 'practice'

export interface ExerciseBase {
  id: string
  generatorId: string
  labelZh: string
  stageLabelZh: string
  promptZh: string
  /** 这道题计入哪些学习项。 */
  itemIds: string[]
  /** 素材标识：出关检验之外，同一次会话里 kind + contentKey 尽量不重复。 */
  contentKey: string
  isHardEvidence: boolean
  /** 只是看卡片、没有对错。 */
  isExposure: boolean
  stage: LadderStage
  role: ExerciseRole
  phase: ExercisePhase
  /** 出关检验重考的次数；第一次出现时没有。 */
  attempt?: number
  examPart?: ExamPart
}

/** 先判意思，再点证据。 */
export interface MeaningStep {
  promptZh: string
  options: string[]
  correctIndex: number
}

export interface WordGloss {
  surface: string
  meaningZh: string
}

export interface KanaIntroExercise extends ExerciseBase {
  module: 'kana'
  kind: 'kana_intro'
  char: string
  script: KanaScript
  romajiLabel: string
  originKanji: string
  mnemonicZh: string
  /** 另一套假名里的写法。只有 showPairChar 为 true 时才能显示。 */
  pairChar: string
  /** 学片假名时为 true（平假名已学过）；学平假名时为 false。 */
  showPairChar: boolean
  note: string
  /** 只含已见过的假名；没有合适的词时为空数组。 */
  sampleWords: (WordGloss & { romaji: string })[]
}

export interface KanaChoiceExercise extends ExerciseBase {
  module: 'kana'
  kind: 'kana_choice'
  char: string
  /** 考试里换字体考；平时不填。 */
  font?: SignFontStyle
  /** 2..4 个，只用已学假名的读音。 */
  options: ChoiceOption[]
  answerId: string
}

export type SignFontStyle = 'gothic' | 'mincho' | 'rounded' | 'handwritten'

export interface KanaFontHuntExercise extends ExerciseBase {
  module: 'kana'
  kind: 'kana_font_hunt'
  /** 题干只给读音。ー、っ 没有读音，给的是大白话说明。 */
  targetRomaji: string
  /** 没有读音可播时为空串。 */
  audioText: string
  /** 只能在答完后揭晓，或用户点「偷看字形」时显示（计 hintUsed）。 */
  targetChar: string
  romajiLabel: string
  cells: { index: number; char: string; font: SignFontStyle; isTarget: boolean }[]
  targetIndexes: number[]
}

export interface KanaConfusableDuelExercise extends ExerciseBase {
  module: 'kana'
  kind: 'kana_confusable_duel'
  confusableId: string
  members: string[]
  options: ChoiceOption[]
  answerId: string
  timeLimitMs: number
  /** 揭晓时才显示。 */
  tipZh: string
  contrastExamples: WordGloss[]
  isKanjiLookalike: boolean
}

export interface KanaWordFillExercise extends ExerciseBase {
  module: 'kana'
  kind: 'kana_word_fill'
  wordId: string
  surface: string
  meaningZh: string
  wordType: KanaWordType
  cells: { text: string; isBlank: boolean }[]
  options: ChoiceOption[]
  answerId: string
  answerChar: string
  /** 整词读音，按假名分节：su · shi。 */
  readingHint: string
  audioText: string
  romaji: string
}

export interface KanaRomajiInputExercise extends ExerciseBase {
  module: 'kana'
  kind: 'kana_romaji_input'
  char: string
  romaji: string
  acceptedRomaji: string[]
  /** 12 个可点的罗马音，手机上不用切键盘。 */
  tiles: string[]
  targetRtMs: number
}

/** 整词认读：一个词顺带考里面的每个假名。 */
export interface KanaWordReadExercise extends ExerciseBase {
  module: 'kana'
  kind: 'kana_word_read'
  wordId: string
  surface: string
  romaji: string
  meaningZh: string
  options: ChoiceOption[]
  answerId: string
  /** 每个错误选项只读错一个假名：选了它，就知道没认出的是哪个。 */
  wrongItemIds: Record<string, string[]>
}

/** 课末小读：全部由学过的假名（加认识的汉字）组成的词和句子，不计分。 */
export interface KanaMiniReadExercise extends ExerciseBase {
  module: 'kana'
  kind: 'kana_mini_read'
  lines: { id: string; ja: string; zh: string }[]
  /** 今天刚学的字，在句子里标出来；巩固课为空。 */
  newChars: string[]
}

export interface KanaWordSprintExercise extends ExerciseBase {
  module: 'kana'
  kind: 'kana_word_sprint'
  words: {
    wordId: string
    surface: string
    romaji: string
    meaningZh: string
    itemIds: string[]
    charCount: number
    /** 不想打字时，点选整词读音。 */
    options: ChoiceOption[]
    answerId: string
  }[]
  charCount: number
  targetMsPerChar: number
}

export interface SkeletonContrastExercise extends ExerciseBase {
  module: 'skeleton'
  kind: 'skeleton_contrast'
  pointId: string
  category: SkeletonCategory
  pattern: string
  plainZh: string
  /** 空串表示两边从第一个字就不同。 */
  sharedStem: string
  forms: [{ full: string; tail: string }, { full: string; tail: string }]
  explainZh: string
  kanjiTrapNoteZh: string
  sentence: { ja: string; zh: string }
  contrastSentence: { ja: string; zh: string }
}

export interface EvidenceFields {
  segments: TextSegment[]
  /** 连续的一段。 */
  targetSegmentIndexes: number[]
}

export interface SkeletonEvidenceExercise extends ExerciseBase, EvidenceFields {
  module: 'skeleton'
  kind: 'skeleton_evidence'
  pointId: string
  sentenceId: string
  ja: string
  zh: string
  questionZh: string
  answerZh: string
  kanjiOnlyTrapZh: string
  plainZh: string
  /** 有它时先判意思再点证据，两步都对才算对。 */
  meaningStep?: MeaningStep
}

export interface SkeletonTrapJudgeExercise extends ExerciseBase, EvidenceFields {
  module: 'skeleton'
  kind: 'skeleton_trap_judge'
  pointId: string
  sentenceId: string
  ja: string
  options: ChoiceOption[]
  answerId: string
  trapId: string
  kanjiOnlyTrapZh: string
  plainZh: string
}

export interface VocabExerciseFields {
  vocabId: string
  category: VocabCategory
  surface: string
  exampleJa: string
  /** 例句里要高亮的位置。 */
  highlight: { start: number; end: number }
  options: ChoiceOption[]
  answerId: string
  /** 答完才显示。 */
  reveal: { readingKana: string; romaji: string; meaningZh: string; exampleZh: string }
}

export interface VocabHiraganaRecallExercise extends ExerciseBase, VocabExerciseFields {
  module: 'vocab'
  kind: 'vocab_hiragana_recall'
  /** 揭晓时亮出的汉字写法（わかる → 分かる）；没有则为空串。 */
  revealKanji: string
}

export interface VocabKatakanaDecodeExercise extends ExerciseBase, VocabExerciseFields {
  module: 'vocab'
  kind: 'vocab_katakana_decode'
  /** 展开它就算用了提示。 */
  soundHint: { unit: string; romajiLabel: string }[]
  revealOrigin: string
}

export interface VocabFalseFriendTrapExercise extends ExerciseBase, VocabExerciseFields {
  module: 'vocab'
  kind: 'vocab_false_friend_trap'
  trapId: string
  flipCard: { surface: string; chineseIntuitionZh: string; realMeaningZh: string }
}

export interface ReadingLine {
  ja: string
  /** 没有口语缩约的短文为空串。 */
  restoredJa: string
  zh: string
  segments: TextSegment[]
  /** 位置相对本行。start..headStart 可折叠，折叠后只剩核心名词。 */
  folds: { start: number; headStart: number; end: number; phrase: string; head: string }[]
}

export interface ReadingHint {
  level: 1 | 2 | 3
  kind: 'structure' | 'restored' | 'translation'
  labelZh: string
  available: boolean
}

export interface ReadingGuidedExercise extends ExerciseBase {
  module: 'reading'
  kind: 'reading_guided'
  passageId: string
  titleZh: string
  level: ReadingLevel
  genre: ReadingGenre
  lines: ReadingLine[]
  /** 有没有口语还原层；没有时不要显示那个入口。 */
  hasRestored: boolean
  hints: [ReadingHint, ReadingHint, ReadingHint]
  sourceName: string
  sourceUrl: string
}

export interface ReadingSpotCheckExercise extends ExerciseBase, EvidenceFields {
  module: 'reading'
  kind: 'reading_spot_check'
  passageId: string
  titleZh: string
  ja: string
  questionZh: string
  answerZh: string
  /** 毕业考里为空串：不给译文。 */
  zh: string
  /** 只有毕业考有。 */
  meaningStep?: MeaningStep
}

export type Exercise =
  | KanaIntroExercise
  | KanaChoiceExercise
  | KanaFontHuntExercise
  | KanaConfusableDuelExercise
  | KanaWordFillExercise
  | KanaRomajiInputExercise
  | KanaWordSprintExercise
  | KanaWordReadExercise
  | KanaMiniReadExercise
  | SkeletonContrastExercise
  | SkeletonEvidenceExercise
  | SkeletonTrapJudgeExercise
  | VocabHiraganaRecallExercise
  | VocabKatakanaDecodeExercise
  | VocabFalseFriendTrapExercise
  | ReadingGuidedExercise
  | ReadingSpotCheckExercise

export type ExerciseKind = Exercise['kind']

/** 不计分的小彩蛋，附在会话末尾。 */
export interface RealJapaneseEgg {
  titleZh: string
  wordId: string
  surface: string
  meaningZh: string
  noteZh: string
}

// ---------------------------------------------------------------- 可插拔生成器

export interface GeneratorContext {
  repo: ContentRepo
  rng: Rng
  /** 围绕哪个学习项出题。 */
  targetId: string
  stage: LadderStage
  /** 出题素材最多用到第几组假名。 */
  maxKanaOrder: number
  /** 到这道题为止见过的假名。不传则按教学顺序推定。 */
  seenKana?: ReadonlySet<string>
  /** 用户主动点名练习时为 true：允许用到还没解锁的易混组。 */
  allowLocked: boolean
  /** 本次会话已用过的 `${kind}:${contentKey}`。 */
  used: ReadonlySet<string>
  /** 指定素材（易混组、单词、例句的 id），全景体验用。 */
  pin?: string
  /** 优先带上这些假名：整词认读用它一次多考几个，课末小读用它挑今天学的字。 */
  prefer?: ReadonlySet<string>
  /** 尽量别带这些假名：刚考过，或这节课已经出现够多次。 */
  avoid?: ReadonlySet<string>
  /** 骨架例句范围：每个点的第 3 句（holdout）留给考试和隔 7 天的复测。默认 practice。 */
  sentenceScope?: 'practice' | 'holdout'
}

export interface ExerciseGenerator {
  id: string
  module: StudyModule
  kind: ExerciseKind
  labelZh: string
  stageLabelZh: string
  minStage: LadderStage
  maxStage: LadderStage
  isHardEvidence: boolean
  /** 只展示、不判对错的卡片。 */
  isExposure?: boolean
  /** 素材不够时返回 null，编排器会换下一种题型。必须是纯函数。 */
  generate(ctx: GeneratorContext): Exercise | null
}

// ---------------------------------------------------------------- 课程设计方案

export interface CourseDesignPreset {
  id: string
  nameZh: string
  descriptionZh: string
  /** 各模块启用的生成器，由易到难。删掉一个 id 就等于下架一种题型。 */
  sequences: Record<StudyModule, string[]>
  /** 覆盖某个生成器适用的阶段。 */
  stageOverrides: Record<string, { minStage: LadderStage; maxStage: LadderStage }>
  /** 自由练习（单一题型、词表批次、阅读分级）的题量，8..12。课程本身的步数由四步结构决定。 */
  sessionSize: number
  /**
   * 复习题数上限。lesson：新课前最多先复习几题，到期的超过这个数，当天就只巩固；
   * consolidation：巩固课最多几题；picked：自己挑的内容前面带几题。
   */
  review: { lesson: number; consolidation: number; picked: number }
  /** 一课里多少比例的内容当课答对过，就开放下一课。 */
  unlockNextGroupRatio: number
  /** 间隔复习天数。 */
  intervalDays: number[]
  /** 短文不是要背的东西：读懂后只回头看这几次，稳了就不再排。 */
  readingIntervalDays: number[]
  /** 答错后多久再出现。 */
  retryAfterMinutes: number
}

// ---------------------------------------------------------------- 会话与结果

interface SessionOptionsBase {
  now: number
  /** 不传则由进度推出；同样的输入得到同样的会话。 */
  seed?: string
  /** 覆盖默认题量。 */
  count?: number
}

export type SessionOptions = SessionOptionsBase &
  (
    | { mode: 'recommended' }
    | { mode: 'kana_group'; groupId: string; exerciseKind?: ExerciseKind }
    | { mode: 'skeleton_group'; groupNo: number; exerciseKind?: ExerciseKind }
    | { mode: 'vocab_batch'; batchNo?: number; category?: VocabCategory; tier?: VocabTier }
    | { mode: 'reading_level'; level?: ReadingLevel; passageId?: string }
    | { mode: 'mixed_showcase' }
    | { mode: 'exam'; examId: ExamId }
    | { mode: 'weakness_drill'; examId: ExamId }
    | { mode: 'baseline' }
  )

export type SessionMode = SessionOptions['mode']

export interface SessionPlan {
  id: string
  mode: SessionMode
  presetId: string
  titleZh: string
  exercises: Exercise[]
  easterEgg: RealJapaneseEgg | null
  /** 断学超过 7 天后的回归热身。 */
  isComeback: boolean
  /** 推荐路线上的这一节是新课还是巩固课；其余情况为 null。 */
  step: 'lesson' | 'consolidation' | null
  /** 今天已学 ≥2 课时的一句提醒，只是建议，不拦人。 */
  gentleRestTipZh: string | null
}

export interface ExerciseResult {
  exerciseId: string
  generatorId: string
  module: StudyModule
  hintUsed: boolean
  answeredAt: number
  /** 逐项记分：一道题涉及多个项时，只有真正错的那几个会降级。 */
  items: { itemId: string; correct: boolean; rtMs: number | null }[]
}

// ---------------------------------------------------------------- 统计

export type LevelCounts = Record<MasteryLevel, number> & { total: number }
export type UnitStatus = 'locked' | 'not_started' | 'in_progress' | 'done'

export interface UnitStats extends LevelCounts {
  id: string
  titleZh: string
  status: UnitStatus
}

export interface NextAction {
  kind: 'lesson' | 'exam' | 'weakness_drill' | 'recheck' | 'done'
  labelZh: string
  /** 交给 buildSessionPlan（补上 now）；全部完成时为 null。 */
  session: { mode: 'recommended' } | { mode: 'exam' | 'weakness_drill'; examId: ExamId } | null
}

export interface StationStats {
  id: 'hiragana' | 'kana_all' | 'skeleton' | 'reading'
  titleZh: string
  examId: ExamId
  /** cleared：考试已通过，或后面的站已通过。没有锁：upcoming 也能直接去考。 */
  status: 'cleared' | 'current' | 'upcoming'
  /** 真正学完的课数，跳级不虚加。 */
  lessonsDone: number
  lessonsTotal: number
  exam: ExamRecord | null
  recheck: 'none' | 'scheduled' | 'due' | 'passed'
  nextAction: NextAction
}

export interface DashboardStats {
  modules: Record<StudyModule, LevelCounts>
  kanaGroups: UnitStats[]
  skeletonGroups: UnitStats[]
  vocabBatches: UnitStats[]
  readingLevels: UnitStats[]
  vocabTiers: Record<VocabTier, LevelCounts>
  stations: [StationStats, StationStats, StationStats, StationStats]
  currentStation: StationStats
  /** 有到期复查时先复查，否则是当前站的下一步。 */
  nextAction: NextAction
  /** 全部学习项合计：今天认过 / 隔天还认得 / 稳了。 */
  mastery: LevelCounts
  baseline: { beforeCorrect: number | null; afterCorrect: number | null; total: number }
  gentleRestTipZh: string | null
}
