import { MAX_CHECKOUT_RETRIES, retryDistance, type Exercise, type ExercisePhase, type SessionPlan } from '../engine/index.ts'

const PHASE: Record<ExercisePhase, { labelZh: string; noteZh: string }> = {
  warmup: { labelZh: '复习', noteZh: '先把快忘的捡回来' },
  learn: { labelZh: '学新', noteZh: '一次只学一点，学完马上用一下' },
  drill: { labelZh: '混练', noteZh: '刚学的，打乱了练' },
  checkout: { labelZh: '出关检验', noteZh: '最后不看提示认一遍，没记住的会再来一次' },
  read: { labelZh: '当天用上', noteZh: '这些字你都学过了，现在能读的真日文' },
  exam: { labelZh: '阶段考试', noteZh: '' },
}

/** 单一题型、体验路线和短文没有「复习 → 学新 → 混练 → 出关」的节奏，直接显示题型名。 */
const hasRhythm = (plan: SessionPlan) => new Set(plan.exercises.map((exercise) => exercise.phase)).size > 1

export function phaseLabel(plan: SessionPlan, exercise: Exercise): string {
  if (plan.mode === 'baseline') return '凭感觉答'
  if (exercise.phase === 'exam') return PHASE.exam.labelZh
  if (exercise.phase !== 'warmup' && (!hasRhythm(plan) || exercise.module === 'reading')) return exercise.labelZh
  return PHASE[exercise.phase].labelZh
}

/** 每进入新的一步时说一句，只在这一步的第一题出现。 */
export function phaseNote(plan: SessionPlan, index: number): string {
  const exercise = plan.exercises[index]
  if (exercise.attempt) return '刚才这题，再来一次'
  if (exercise.phase === 'warmup' && plan.step === 'consolidation') return index === 0 ? '今天不学新的，把学过的认牢' : ''
  if (exercise.phase === 'read' && plan.step === 'consolidation') return plan.exercises.findIndex((item) => item.phase === 'read') === index ? '再用学过的字读几句' : ''
  if (plan.isComeback) return index === 0 ? '好久不见，先认几个快忘的' : ''
  if (exercise.phase === 'exam' || !hasRhythm(plan) || (exercise.module === 'reading' && exercise.phase !== 'warmup')) return ''
  return plan.exercises.findIndex((item) => item.phase === exercise.phase) === index ? PHASE[exercise.phase].noteZh : ''
}

/** 进度条按步骤分段。 */
export function phaseSegments(plan: SessionPlan, finished: number): { size: number; done: number }[] {
  const segments: { phase: string; size: number; done: number }[] = []
  plan.exercises.forEach((exercise, index) => {
    const key = exercise.examPart ?? exercise.phase
    if (segments.at(-1)?.phase !== key) segments.push({ phase: key, size: 0, done: 0 })
    const last = segments[segments.length - 1]
    last.size += 1
    if (index < finished) last.done += 1
  })
  return segments
}

export interface WrongText {
  title: string
  note: string
}

/** 答错之后会发生什么，照实说：真的会重考才说会重考。 */
export function wrongNote(plan: SessionPlan, exercise: Exercise): WrongText {
  if (exercise.phase === 'checkout')
    return { title: '这个还不稳', note: (exercise.attempt ?? 0) < MAX_CHECKOUT_RETRIES ? '没关系，这题放到最后再来一次。' : '先放你过关，下次复习最先练它。' }
  const distance = retryDistance(plan, exercise)
  return { title: distance === null ? '记一下正确答案' : distance > 1 ? '记一下，隔几题再考你一次' : '记一下，下一题再来一次', note: '' }
}
