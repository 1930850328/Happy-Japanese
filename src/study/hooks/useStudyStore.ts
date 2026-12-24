import { useMemo, useState } from 'react'
import { create } from 'zustand'

import {
  applyExamOutcome,
  applyExerciseResult,
  buildSessionPlan,
  completeSession,
  computeDashboardStats,
  createInitialProgress,
  evaluateExamResult,
  getPreset,
  LocalStorageProgressRepository,
  parkForWarmup,
  PROGRESS_STORAGE_KEY,
  recordBaseline,
  toExerciseResult,
  type BaselineAnswer,
  type DashboardStats,
  type ExamEvaluation,
  type ExamId,
  type ExamResult,
  type Exercise,
  type ProgressRepository,
  type SessionOptions,
  type SessionPlan,
  type UserProgressState,
} from '../engine/index.ts'

export interface AnswerInput {
  correct: boolean
  rtMs?: number
  hintUsed?: boolean
  wrongItemIds?: readonly string[]
}

/** 一场考试交卷后的结果。 */
export interface ExamOutcome {
  evaluation: ExamEvaluation
  /** 这次是不是 14 天后的到期复查。 */
  isRecheck: boolean
  /** 这次之前就已经考过。 */
  passedBefore: boolean
}

export type BaselineStage = 'before' | 'after'

interface StudyStore {
  ready: boolean
  /** 写入失败（空间不足、隐私模式）时为 true，界面给一句提示，不打断学习。 */
  saveFailed: boolean
  progress: UserProgressState
  setPreset(presetId: string): void
  record(exercise: Exercise, answer: AnswerInput): void
  /** 出关检验始终没过的项，排到下次复习最前面。 */
  parkItems(itemIds: readonly string[]): void
  finishSession(seconds: number, context: { step: SessionPlan['step']; weaknessDrillExamId?: ExamId }): void
  /** 交卷：评分并写进进度。考试答案不逐项记分，不影响平时的掌握状态。 */
  finishExam(examId: ExamId, results: readonly ExamResult[]): ExamOutcome
  /** 还没有「学之前」的成绩时记成之前，否则记成之后。 */
  saveBaseline(answers: readonly Omit<BaselineAnswer, 'answeredAt'>[]): BaselineStage
  /** 用导入的备份整个替换当前进度。 */
  replaceProgress(progress: UserProgressState): void
}

const repository: ProgressRepository = new LocalStorageProgressRepository()

export const useStudyStore = create<StudyStore>((set, get) => {
  const commit = (progress: UserProgressState) => {
    set({ progress })
    repository.save(progress).then(
      () => set({ saveFailed: false }),
      () => set({ saveFailed: true }),
    )
  }
  return {
    ready: false,
    saveFailed: false,
    progress: createInitialProgress(0),
    setPreset: (presetId) => commit({ ...get().progress, activePresetId: getPreset(presetId).id, updatedAt: Date.now() }),
    record: (exercise, answer) => commit(applyExerciseResult(get().progress, toExerciseResult(exercise, { ...answer, answeredAt: Date.now() }))),
    parkItems: (itemIds) => { if (itemIds.length > 0) commit(parkForWarmup(get().progress, itemIds)) },
    finishSession: (seconds, context) => commit(completeSession(get().progress, { seconds, now: Date.now(), ...context })),
    finishExam: (examId, results) => {
      const now = Date.now()
      const { progress } = get()
      const before = progress.exams[examId]
      const evaluation = evaluateExamResult(examId, results, now)
      commit(applyExamOutcome(progress, examId, evaluation, now))
      const passedBefore = before?.passed ?? false
      return { evaluation, passedBefore, isRecheck: passedBefore && typeof before?.recheckDueAt === 'number' && now >= before.recheckDueAt }
    },
    saveBaseline: (answers) => {
      const { progress } = get()
      const answeredAt = Date.now()
      const stage: BaselineStage = progress.baselineAnswers.before.length === 0 ? 'before' : 'after'
      commit({ ...recordBaseline(progress, stage, answers.map((answer) => ({ ...answer, answeredAt }))), updatedAt: answeredAt })
      return stage
    },
    replaceProgress: commit,
  }
})

async function hydrate() {
  let progress: UserProgressState | null = null
  try {
    progress = await repository.load()
  } catch {
    // 读不出来就从头开始，页面照常可用。
  }
  useStudyStore.setState({ ready: true, progress: progress ?? createInitialProgress(Date.now()) })
}

void hydrate()

// 另一个标签页学了新内容时跟上，免得两边互相覆盖。
if (typeof window !== 'undefined')
  window.addEventListener('storage', (event) => {
    if (event.key === PROGRESS_STORAGE_KEY) void hydrate()
  })

export function useDashboardStats(): DashboardStats {
  const progress = useStudyStore((state) => state.progress)
  const [now] = useState(() => Date.now())
  return useMemo(() => computeDashboardStats(progress, { now: Math.max(now, progress.updatedAt) }), [now, progress])
}

/** 按当前进度和当前方案出一节课。参数不合法时引擎会抛错，由调用方处理。 */
export function planSession(options: SessionOptions, progress: UserProgressState): SessionPlan {
  return buildSessionPlan(options, progress, getPreset(progress.activePresetId))
}
