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
export type MasteryLevel = 'unseen' | 'learning' | 'familiar' | 'mastered'

/** 时间一律是毫秒时间戳，由调用方传入，引擎自己不看钟。 */
export interface ItemProgress {
  id: string
  module: StudyModule
  level: MasteryLevel
  seenCount: number
  correctCount: number
  wrongCount: number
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

export interface UserProgressState {
  version: 1
  /** 没有记录的 id 等同于 unseen。 */
  items: Record<string, ItemProgress>
  completedSessions: number
  totalStudySeconds: number
  /** 已开放到第几组假名（1..22）。 */
  unlockedKanaGroupOrder: number
  activePresetId: string
  updatedAt: number
}

// ---------------------------------------------------------------- 难度阶梯

/** 0 初见；1 刚学完；2 单个认熟；3 主动回想；4 提速与保持。由掌握度和连胜推出，不单独存。 */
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
  /** 同一次会话里 kind + contentKey 不重复。 */
  contentKey: string
  isHardEvidence: boolean
  /** 只是看卡片、没有对错。 */
  isExposure: boolean
  stage: LadderStage
  role: ExerciseRole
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
  pairChar: string
  note: string
  sampleWords: (WordGloss & { romaji: string })[]
}

export interface KanaChoiceExercise extends ExerciseBase {
  module: 'kana'
  kind: 'kana_choice'
  char: string
  options: ChoiceOption[]
  answerId: string
}

export type SignFontStyle = 'gothic' | 'mincho' | 'rounded' | 'handwritten'

export interface KanaFontHuntExercise extends ExerciseBase {
  module: 'kana'
  kind: 'kana_font_hunt'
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
  /** 揭晓时显示；带汉字的词为空，因为汉字读音不考。 */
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
  zh: string
}

export type Exercise =
  | KanaIntroExercise
  | KanaChoiceExercise
  | KanaFontHuntExercise
  | KanaConfusableDuelExercise
  | KanaWordFillExercise
  | KanaRomajiInputExercise
  | KanaWordSprintExercise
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
  /** 用户主动点名练习时为 true：允许用到还没解锁的易混组。 */
  allowLocked: boolean
  /** 本次会话已用过的 `${kind}:${contentKey}`。 */
  used: ReadonlySet<string>
  /** 指定素材（易混组、单词、例句的 id），全景体验用。 */
  pin?: string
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

export interface LadderRule {
  /** 连续无提示答对几次，从 learning 升 familiar。 */
  familiarStreak: number
  /** 连续无提示答对至少几次，且这一次是硬证据题，才升 mastered。 */
  masteredStreak: number
}

export interface CourseDesignPreset {
  id: string
  nameZh: string
  descriptionZh: string
  /** 各模块启用的生成器，由易到难。删掉一个 id 就等于下架一种题型。 */
  sequences: Record<StudyModule, string[]>
  /** 覆盖某个生成器适用的阶段。 */
  stageOverrides: Record<string, { minStage: LadderStage; maxStage: LadderStage }>
  /** 每节题量，8..12。 */
  sessionSize: number
  review: { maxRatio: number; maxCount: number }
  /** 推荐模式下，复习之外的题怎么分给四个模块。 */
  slots: Record<StudyModule, number>
  /** 一节最多引入几个新项。 */
  maxNewItems: Record<StudyModule, number>
  ladder: Record<StudyModule, LadderRule>
  /** 本组多少比例的假名达到 familiar，就开放下一组。 */
  unlockNextGroupRatio: number
  /** 间隔复习天数。 */
  intervalDays: number[]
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
    | { mode: 'vocab_batch'; batchNo?: number; category?: VocabCategory }
    | { mode: 'reading_level'; level?: ReadingLevel; passageId?: string }
    | { mode: 'mixed_showcase' }
  )

export type SessionMode = SessionOptions['mode']

export interface SessionPlan {
  id: string
  mode: SessionMode
  presetId: string
  titleZh: string
  exercises: Exercise[]
  easterEgg: RealJapaneseEgg | null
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

export interface Milestone {
  id: string
  titleZh: string
  reached: boolean
}

export interface DashboardStats {
  modules: Record<StudyModule, LevelCounts>
  kanaGroups: UnitStats[]
  skeletonGroups: UnitStats[]
  vocabBatches: UnitStats[]
  readingLevels: UnitStats[]
  /** 31..96，估算值。 */
  coveragePercent: number
  milestones: Milestone[]
  currentMilestone: Milestone
  nextMilestone: Milestone | null
}
