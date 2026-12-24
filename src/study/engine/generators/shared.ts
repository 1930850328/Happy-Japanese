import type { ChoiceOption, ExerciseBase, ExerciseGenerator, GeneratorContext } from '../types.ts'
import type { Rng } from '../rng.ts'

type GeneratorMeta = Omit<ExerciseGenerator, 'generate'>

/** 拼出每道题共有的字段。role 由编排器改写。 */
export function baseOf(
  meta: GeneratorMeta,
  ctx: GeneratorContext,
  fields: { promptZh: string; contentKey: string; itemIds?: string[] },
): ExerciseBase {
  return {
    id: `${meta.kind}:${fields.contentKey}`,
    generatorId: meta.id,
    labelZh: meta.labelZh,
    stageLabelZh: meta.stageLabelZh,
    promptZh: fields.promptZh,
    itemIds: fields.itemIds ?? [ctx.targetId],
    contentKey: fields.contentKey,
    isHardEvidence: meta.isHardEvidence,
    isExposure: meta.isExposure ?? false,
    stage: ctx.stage,
    role: 'practice',
    phase: 'drill',
  }
}

/** 第一项是正确答案；打乱后返回选项和答案 id。 */
export function buildOptions(rng: Rng, correct: string, wrong: readonly string[]): { options: ChoiceOption[]; answerId: string; idOf: (text: string) => string } {
  const options = rng.shuffle([correct, ...wrong]).map((text, index) => ({ id: `o${index + 1}`, text }))
  const idOf = (text: string) => options.find((option) => option.text === text)?.id ?? ''
  return { options, answerId: idOf(correct), idOf }
}

/** 优先选没用过的素材；全用过了返回 undefined。 */
export function pickUnused<T>(ctx: GeneratorContext, kind: string, items: readonly T[], keyOf: (item: T) => string): T | undefined {
  if (ctx.pin) {
    const pinned = items.find((item) => keyOf(item) === ctx.pin)
    if (pinned) return pinned
  }
  return ctx.rng.pick(items.filter((item) => !ctx.used.has(`${kind}:${keyOf(item)}`)))
}
