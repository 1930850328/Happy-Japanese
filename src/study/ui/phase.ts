import { MAX_CHECKOUT_RETRIES, type Exercise, type ExercisePhase, type SessionPlan } from '../engine/index.ts'

const PHASE: Record<ExercisePhase, { labelZh: string; noteZh: string }> = {
  warmup: { labelZh: '热身', noteZh: '先认几个学过的' },
  learn: { labelZh: '学新', noteZh: '一次只学一点，学完马上用一下' },
  drill: { labelZh: '混练', noteZh: '刚学的，打乱了练' },
  checkout: { labelZh: '出关检验', noteZh: '最后不看提示认一遍，没记住的会再来一次' },
  exam: { labelZh: '阶段考试', noteZh: '' },
}

/** 单一题型、体验路线和短文没有「热身 → 学新 → 混练 → 出关」的节奏，直接显示题型名。 */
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

/** 出关检验答错之后会发生什么，说清楚免得慌。 */
export function wrongNote(exercise: Exercise): string {
  if (exercise.phase !== 'checkout') return ''
  return (exercise.attempt ?? 0) < MAX_CHECKOUT_RETRIES ? '没关系，这题放到最后再来一次。' : '先放你过关，下次热身最先练它。'
}
