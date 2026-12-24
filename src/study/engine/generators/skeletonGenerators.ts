import type { SkeletonSentence } from '../../../generated/content/types.ts'
import type { ExerciseGenerator, GeneratorContext, MeaningStep } from '../types.ts'
import { baseOf, buildOptions, pickUnused } from './shared.ts'

/** 每个点平时只用前 2 句，第 3 句留给阶段考试和隔 7 天的复测。 */
export const PRACTICE_SENTENCES = 2

export function sentencesInScope(ctx: Pick<GeneratorContext, 'repo' | 'targetId' | 'sentenceScope' | 'pin'>): SkeletonSentence[] {
  const all = ctx.repo.sentencesByPoint.get(ctx.targetId) ?? []
  const pinned = all.filter((sentence) => sentence.id === ctx.pin)
  if (pinned.length > 0) return pinned
  return ctx.sentenceScope === 'holdout' ? all.slice(PRACTICE_SENTENCES) : all.slice(0, PRACTICE_SENTENCES)
}

/** 优先用假名都学过的例句；一句都没有时才放开（用户自己点进来的情况）。 */
function sentencesFor(ctx: GeneratorContext): SkeletonSentence[] {
  const all = sentencesInScope(ctx)
  const readable = all.filter((sentence) => ctx.repo.groupOrder(sentence.min_kana_group_id) <= ctx.maxKanaOrder)
  return readable.length > 0 || !ctx.allowLocked ? readable : all
}

/** 拆出两种说法开头相同的部分和各自不同的尾巴。 */
export function splitContrast(pair: readonly [string, string]): { sharedStem: string; tails: [string, string] } {
  const [a, b] = pair
  let size = 0
  while (size < a.length && size < b.length && a[size] === b[size]) size += 1
  return { sharedStem: a.slice(0, size), tails: [a.slice(size), b.slice(size)] }
}

const contrastMeta = {
  id: 'skeleton_contrast', module: 'skeleton', kind: 'skeleton_contrast', labelZh: '看清差在哪', stageLabelZh: '初见',
  minStage: 0, maxStage: 0, isHardEvidence: false, isExposure: true,
} as const

export const skeletonContrast: ExerciseGenerator = {
  ...contrastMeta,
  generate(ctx) {
    const point = ctx.repo.pointById.get(ctx.targetId)
    const sentence = sentencesFor(ctx)[0]
    if (!point || !sentence || ctx.used.has(`skeleton_contrast:${point.id}`)) return null
    const { sharedStem, tails } = splitContrast(point.contrast_pair)
    return {
      ...baseOf(contrastMeta, ctx, { promptZh: '只差几个字，意思就变了', contentKey: point.id }),
      module: 'skeleton', kind: 'skeleton_contrast',
      pointId: point.id,
      category: point.category,
      pattern: point.pattern,
      plainZh: point.plain_zh,
      sharedStem,
      forms: [
        { full: point.contrast_pair[0], tail: tails[0] },
        { full: point.contrast_pair[1], tail: tails[1] },
      ],
      explainZh: point.contrast_explain_zh,
      kanjiTrapNoteZh: point.kanji_trap_note_zh,
      sentence: { ja: sentence.ja, zh: sentence.zh },
      contrastSentence: { ja: sentence.contrast_ja, zh: sentence.contrast_zh },
    }
  },
}

const normalizeZh = (text: string) => text.replace(/[\s。！？，、（）()「」]/g, '')

/** 从「只看汉字会以为……」里取出误解本身；取不到就用对比句的意思。和正解分不开时返回 null。 */
export function trapReading(sentence: SkeletonSentence): string | null {
  const match = /(?:以为|读成)([^「，]*)(?:「([^」]+)」)?/.exec(sentence.kanji_only_trap_zh)
  const raw = (match?.[2] ?? match?.[1] ?? '').trim().replace(/^是/, '')
  const correct = normalizeZh(sentence.zh)
  for (const candidate of [raw, sentence.contrast_zh]) {
    const text = normalizeZh(candidate)
    if (text === '' || text === correct || (text.length > 1 && (correct.endsWith(text) || text.endsWith(correct)) && candidate !== raw)) continue
    return /[。！？]$/.test(candidate) ? candidate : `${candidate}。`
  }
  return null
}

/**
 * 这些句子的对比句放在一起并不对立（两句可以同时成立，或中文几乎同义），
 * 做成选择题会冤枉人，所以只点证据、不判意思。
 */
const UNCLEAR_CONTRAST = new Set([
  'sk_009_1', 'sk_013_1', 'sk_020_2', 'sk_029_3', 'sk_031_2', 'sk_033_2', 'sk_035_1', 'sk_049_1', 'sk_049_2', 'sk_056_2', 'sk_086_3', 'sk_087_3',
])

/** 两个错误选项说的是一回事：互相包含，或用字几乎一样。留着会让人靠排除法蒙对。 */
const tooClose = (a: string, b: string) => {
  const [x, y] = [normalizeZh(a), normalizeZh(b)]
  if (x.includes(y) || y.includes(x)) return true
  const [p, q] = [new Set(x), new Set(y)]
  return (2 * [...p].filter((char) => q.has(char)).length) / (p.size + q.size) > 0.7
}

/** 和正解比要严格：「不去」包含「去」，但意思相反，是好选项。只有字面相同（或只多个「我」）才算同义。 */
const saysTheSame = (correct: string, other: string) => [normalizeZh(other), `我${normalizeZh(other)}`].includes(normalizeZh(correct))

const withStop = (text: string) => (/[。！？]$/.test(text) ? text : `${text}。`)

/** 「语气客气还是随便？」这类问题自带两个对立选项。 */
function eitherOr(sentence: SkeletonSentence): [string, string] | null {
  const other = /(.)还是(.+)？$/.exec(sentence.question_zh)?.[2]
  return other && !tooClose(other, sentence.answer_zh) ? [sentence.answer_zh, other] : null
}

/** 先判意思：真意思 vs 汉字直觉的误解 vs 对比句的意思。凑不出干净对立的选项时不给。 */
function meaningStepOf(ctx: GeneratorContext, sentence: SkeletonSentence): MeaningStep | undefined {
  const hasTrap = sentence.kanji_only_trap_zh !== ''
  const trap = hasTrap ? trapReading(sentence) : null
  const contrast = sentence.contrast_zh
  // 带括号说明的对比句是补充语气用的，字面意思往往相同。
  const isClear = !UNCLEAR_CONTRAST.has(sentence.id) && (hasTrap || !/（/.test(contrast + sentence.zh)) && !saysTheSame(sentence.zh, contrast)
  let wrong = [...(trap ? [trap] : []), ...(isClear ? [contrast] : [])]
  // 两个错项说的是一回事时，只留更完整的那个。
  if (wrong.length === 2 && tooClose(wrong[0], wrong[1])) wrong = [wrong[0].length > wrong[1].length ? wrong[0] : wrong[1]]
  let correct = sentence.zh
  let promptZh = '这句话是什么意思？'
  if (wrong.length === 0) {
    const pair = hasTrap ? eitherOr(sentence) : null
    if (!pair) return undefined
    correct = pair[0]
    wrong = [pair[1]]
    promptZh = sentence.question_zh
  }
  const options = ctx.rng.shuffle([correct, ...wrong])
  return { promptZh, options: options.map(withStop), correctIndex: options.indexOf(correct) }
}

const trapMeta = {
  id: 'skeleton_trap_judge', module: 'skeleton', kind: 'skeleton_trap_judge', labelZh: '别被汉字骗了', stageLabelZh: '刚学完',
  minStage: 1, maxStage: 3, isHardEvidence: false,
} as const

export const skeletonTrapJudge: ExerciseGenerator = {
  ...trapMeta,
  generate(ctx) {
    const point = ctx.repo.pointById.get(ctx.targetId)
    const usable = sentencesFor(ctx).filter((sentence) => sentence.kanji_only_trap_zh !== '' && trapReading(sentence) !== null)
    const sentence = pickUnused(ctx, 'skeleton_trap_judge', usable, (entry) => entry.id)
    const trap = sentence && trapReading(sentence)
    const evidence = sentence && ctx.repo.segmenter.splitEvidence(sentence.ja, sentence.evidence_span)
    if (!point || !sentence || !trap || !evidence) return null
    const { options, answerId, idOf } = buildOptions(ctx.rng, sentence.zh, [trap])
    return {
      ...baseOf(trapMeta, ctx, { promptZh: '这句话到底是哪个意思？', contentKey: sentence.id }),
      module: 'skeleton', kind: 'skeleton_trap_judge',
      pointId: point.id,
      sentenceId: sentence.id,
      ja: sentence.ja,
      options,
      answerId,
      trapId: idOf(trap),
      kanjiOnlyTrapZh: sentence.kanji_only_trap_zh,
      plainZh: point.plain_zh,
      ...evidence,
    }
  },
}

const evidenceMeta = {
  id: 'skeleton_evidence', module: 'skeleton', kind: 'skeleton_evidence', labelZh: '点证据', stageLabelZh: '真懂了吗',
  minStage: 1, maxStage: 4, isHardEvidence: true,
} as const

export const skeletonEvidence: ExerciseGenerator = {
  ...evidenceMeta,
  generate(ctx) {
    const point = ctx.repo.pointById.get(ctx.targetId)
    const sentence = pickUnused(ctx, 'skeleton_evidence', sentencesFor(ctx), (entry) => entry.id)
    const evidence = sentence && ctx.repo.segmenter.splitEvidence(sentence.ja, sentence.evidence_span)
    if (!point || !sentence || !evidence) return null
    const meaningStep = meaningStepOf(ctx, sentence)
    return {
      ...baseOf(evidenceMeta, ctx, { promptZh: '点出决定答案的那几个字', contentKey: sentence.id }),
      module: 'skeleton', kind: 'skeleton_evidence',
      pointId: point.id,
      sentenceId: sentence.id,
      ja: sentence.ja,
      zh: sentence.zh,
      questionZh: sentence.question_zh,
      answerZh: sentence.answer_zh,
      kanjiOnlyTrapZh: sentence.kanji_only_trap_zh,
      plainZh: point.plain_zh,
      ...(meaningStep ? { meaningStep } : {}),
      ...evidence,
    }
  },
}

export const skeletonGenerators: ExerciseGenerator[] = [skeletonContrast, skeletonTrapJudge, skeletonEvidence]
