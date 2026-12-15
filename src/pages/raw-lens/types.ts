/**
 * LensAnalysisSchema —— 生肉透镜的结构化句法契约。
 *
 * 本地引擎（analyzer.ts）、预解析语料（corpus.ts）和可插拔的
 * `/api/lens-parse` LLM 增强接口都必须产出同一份结构，渲染层只认这份契约。
 */

export const LENS_SCHEMA_VERSION = 1

/** 高危项：不允许靠「没点 = 看懂」自动退潮，必须经过「指给我看」。 */
export type Danger = 'passive' | 'causative' | 'negflip' | 'falsefriend'

/** 片假名四类标签。 */
export type KataTag = '外来语' | '缩写' | '强调词' | '拟声词'

export type TokenKind = 'kanji' | 'glue' | 'kana' | 'kata' | 'tail' | 'latin' | 'punct'

/** 长假名尾巴拆出来的一块乐高。 */
export type LensPiece = {
  text: string
  /** ≤15 字大白话。 */
  gloss: string
  /** Known Map 键。 */
  key?: string
  neg?: boolean
  danger?: Danger
  /** 口语缩约对应的标准形片段。 */
  restore?: string
}

export type LensToken = {
  text: string
  kind: TokenKind
  /** Known Map 键：g: 胶水 / t: 尾巴 / c: 缩约 / f: 假朋友 / w: 假名词 / k: 片假名 / x: 汉字词。 */
  key?: string
  /** ≤15 字大白话。 */
  gloss?: string
  neg?: boolean
  /** 句尾谓语（加粗）。 */
  final?: boolean
  danger?: Danger
  falseFriend?: { not: string; is: string }
  kata?: { romaji: string; tag: KataTag; wasei?: boolean }
  /** kind === 'tail'：词干 + 拆片。 */
  stem?: { text: string; gloss?: string; key?: string }
  pieces?: LensPiece[]
  /** 整条尾巴倒着读出来的大白话。 */
  whole?: string
  /** 口语缩约的标准形还原层。 */
  restore?: string[]
}

/** 定语块：tokens[start..end]（含两端），接缝在 end 之后。 */
export type LensModifier = { start: number; end: number }

export type LensSentence = {
  text: string
  tokens: LensToken[]
  modifiers: LensModifier[]
  /** 被省略的主语，例如「我」。 */
  ghost?: string
  /** 「を」所在 token 下标（X 光第二拍）。 */
  objectIndex?: number
  /** 句尾谓语 token 下标（X 光第一拍）。 */
  finalIndex?: number
  /** 整句中文；本地引擎不提供。 */
  zh?: string
}

export type LensEngine = 'local' | 'curated' | 'llm'

export type LensAnalysis = {
  schema: typeof LENS_SCHEMA_VERSION
  hash: string
  engine: LensEngine
  text: string
  sentences: LensSentence[]
}

const KINDS: readonly string[] = ['kanji', 'glue', 'kana', 'kata', 'tail', 'latin', 'punct']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isToken(value: unknown): value is LensToken {
  if (!isRecord(value)) return false
  if (typeof value.text !== 'string' || !KINDS.includes(value.kind as string)) return false
  if (value.pieces !== undefined) {
    if (!Array.isArray(value.pieces)) return false
    if (!value.pieces.every((p) => isRecord(p) && typeof p.text === 'string' && typeof p.gloss === 'string')) return false
  }
  return true
}

function isSentence(value: unknown): value is LensSentence {
  if (!isRecord(value)) return false
  if (typeof value.text !== 'string' || !Array.isArray(value.tokens) || !Array.isArray(value.modifiers)) return false
  if (!value.tokens.every(isToken)) return false
  const count = value.tokens.length
  return value.modifiers.every(
    (m) =>
      isRecord(m) &&
      Number.isInteger(m.start) &&
      Number.isInteger(m.end) &&
      (m.start as number) >= 0 &&
      (m.end as number) < count &&
      (m.start as number) <= (m.end as number),
  )
}

/** 运行时契约校验：远端（LLM）返回的任何东西都必须先过这一关。 */
export function isLensAnalysis(value: unknown): value is LensAnalysis {
  if (!isRecord(value)) return false
  if (value.schema !== LENS_SCHEMA_VERSION) return false
  if (typeof value.text !== 'string' || typeof value.hash !== 'string') return false
  return Array.isArray(value.sentences) && value.sentences.every(isSentence)
}
