import { useEffect, useState } from 'react'

import { applyCheckoutAnswer, contentRepo, levelOf, levelRank, type Exercise, type MasteryLevel, type SessionOptions, type SessionPlan } from '../engine/index.ts'
import { planSession, useStudyStore, type AnswerInput } from './useStudyStore.ts'

export interface LogEntry {
  exerciseId: string
  scored: boolean
  correct: boolean
  rtMs: number | null
  hintUsed: boolean
}

interface SessionState {
  /** 同一次打开（刷新后不变）才能接着做。 */
  key: string
  contentHash: string
  plan: SessionPlan
  /** 0..n-1 做题；n 之后依次是彩蛋（如果有）和结算。 */
  index: number
  log: LogEntry[]
  startLevels: Record<string, MasteryLevel>
  activeMs: number
}

const STORAGE_KEY = 'happy-japanese.study.session.v2'
/** 放下手机去忙别的，不算学习时间。 */
const MAX_MS_PER_EXERCISE = 180_000

function restore(key: string): SessionState | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    const saved = raw ? (JSON.parse(raw) as SessionState) : null
    return saved && saved.key === key && saved.contentHash === contentRepo.meta.content_hash ? saved : null
  } catch {
    return null
  }
}

function persist(state: SessionState) {
  // 正在看答案时刷新，这题已经记过分，回来直接到下一题。
  const index = Math.max(state.index, Math.min(state.log.length, state.plan.exercises.length))
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, index }))
  } catch {
    // 存不下就只是刷新后重新开始这一节。
  }
}

function start(key: string, options: SessionOptions): SessionState {
  const { progress } = useStudyStore.getState()
  const plan = planSession(options, progress)
  const ids = new Set(plan.exercises.flatMap((exercise) => exercise.itemIds))
  return {
    key,
    contentHash: contentRepo.meta.content_hash,
    plan,
    index: 0,
    log: [],
    startLevels: Object.fromEntries([...ids].map((id) => [id, levelOf(progress, id)])),
    activeMs: 0,
  }
}

export type SessionStage = 'exercise' | 'egg' | 'result'

export interface StudySession {
  plan: SessionPlan
  index: number
  stage: SessionStage
  exercise: Exercise | null
  log: LogEntry[]
  /** 本节里等级上升的学习项。 */
  upgraded: { id: string; from: MasteryLevel; to: MasteryLevel }[]
  answer(input: AnswerInput): void
  next(): void
}

/** 调用方用 key 保证：换一节课就重新挂载。需要在进度读取完成后才挂载。 */
export function useStudySession(key: string, options: SessionOptions): StudySession {
  const [state, setState] = useState<SessionState>(() => restore(key) ?? start(key, options))
  const progress = useStudyStore((store) => store.progress)
  useEffect(() => persist(state), [state])

  const { plan, index, log } = state
  const total = plan.exercises.length
  const stage: SessionStage = index < total ? 'exercise' : index === total && plan.easterEgg ? 'egg' : 'result'
  const exercise = plan.exercises[index] ?? null

  const answer = (input: AnswerInput) => {
    if (!exercise || log.length > index) return
    // 刚在短文里看过译文，读后题就不能算「无提示」。
    const readWithHelp =
      exercise.kind === 'reading_spot_check' &&
      plan.exercises.some((item, at) => item.kind === 'reading_guided' && item.passageId === exercise.passageId && log[at]?.hintUsed)
    const final = { ...input, hintUsed: Boolean(input.hintUsed) || readWithHelp }
    const store = useStudyStore.getState()
    store.record(exercise, final)
    // 出关检验答错的题插回队尾，所以总题数可能变多。
    const checked = applyCheckoutAnswer(plan, exercise.id, input.correct && !final.hintUsed)
    store.parkItems(checked.parkedItemIds)
    const activeMs = state.activeMs + Math.min(input.rtMs ?? 0, MAX_MS_PER_EXERCISE)
    if (index === checked.plan.exercises.length - 1) store.finishSession(activeMs / 1000)
    setState({
      ...state,
      plan: checked.plan,
      activeMs,
      log: [...log, { exerciseId: exercise.id, scored: !exercise.isExposure, correct: input.correct, rtMs: input.rtMs ?? null, hintUsed: final.hintUsed }],
    })
  }

  return {
    plan,
    index,
    stage,
    exercise,
    log,
    upgraded: Object.entries(state.startLevels).flatMap(([id, from]) => {
      const to = levelOf(progress, id)
      return levelRank(to) > levelRank(from) ? [{ id, from, to }] : []
    }),
    answer,
    next: () => setState((current) => ({ ...current, index: current.index + 1 })),
  }
}
