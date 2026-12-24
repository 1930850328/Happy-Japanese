import { useMemo, useState } from 'react'
import { create } from 'zustand'

import {
  applyExerciseResult,
  buildSessionPlan,
  completeSession,
  computeDashboardStats,
  createInitialProgress,
  getPreset,
  LocalStorageProgressRepository,
  parkForWarmup,
  PROGRESS_STORAGE_KEY,
  toExerciseResult,
  type DashboardStats,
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

interface StudyStore {
  ready: boolean
  /** 写入失败（空间不足、隐私模式）时为 true，界面给一句提示，不打断学习。 */
  saveFailed: boolean
  progress: UserProgressState
  setPreset(presetId: string): void
  record(exercise: Exercise, answer: AnswerInput): void
  /** 出关检验始终没过的项，排到下次热身最前面。 */
  parkItems(itemIds: readonly string[]): void
  finishSession(seconds: number): void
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
    finishSession: (seconds) => commit(completeSession(get().progress, { seconds, now: Date.now() })),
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
