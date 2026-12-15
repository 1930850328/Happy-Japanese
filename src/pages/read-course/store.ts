import { useSyncExternalStore } from 'react'

/** 「日语只读课」的本地进度。只存浏览器 localStorage，不上传。 */

export type Theme = 'day' | 'night'

export type ItemStat = {
  /** 答错次数（累计）。 */
  wrong: number
  /** 答对次数（累计）。 */
  right: number
  /** 点开看释义的次数（累计）。 */
  taps: number
  /** 当前还需要补的量：答错 +2、点词 +1、答对 −1。归零即视为掌握。 */
  debt: number
}

export type ReadProgress = {
  v: 1
  theme: Theme
  /** 已完成的课：最近一次完成时间与完成次数。 */
  done: Record<number, { at: number; times: number }>
  items: Record<string, ItemStat>
  lastStudyAt: number | null
  /** 学到一半离开时的位置。 */
  resume: { lesson: number; step: number } | null
}

export const STORAGE_KEY = 'readcourse.progress.v1'

const EMPTY: ReadProgress = { v: 1, theme: 'day', done: {}, items: {}, lastStudyAt: null, resume: null }

function load(): ReadProgress {
  if (typeof window === 'undefined') return EMPTY
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as Partial<ReadProgress>
    if (parsed.v !== 1) return EMPTY
    return {
      v: 1,
      theme: parsed.theme === 'night' ? 'night' : 'day',
      done: parsed.done ?? {},
      items: parsed.items ?? {},
      lastStudyAt: typeof parsed.lastStudyAt === 'number' ? parsed.lastStudyAt : null,
      resume: parsed.resume ?? null,
    }
  } catch {
    return EMPTY
  }
}

let state: ReadProgress = load()
const listeners = new Set<() => void>()

function commit(next: ReadProgress) {
  state = next
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // 存不进去（隐私模式等）也不影响本次学习。
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getProgress(): ReadProgress {
  return state
}

export function useProgress(): ReadProgress {
  return useSyncExternalStore(subscribe, getProgress, getProgress)
}

const blank = (): ItemStat => ({ wrong: 0, right: 0, taps: 0, debt: 0 })

/** 同一项每错满 3 次，提示一次形近对比。 */
export const CONFUSE_EVERY = 3

/**
 * 记一次小判断的结果。
 * 返回这次刚好错满 3 次（或 6、9…次）的条目，用来弹出形近对比提示。
 */
export function recordAnswer(itemIds: string[], correct: boolean): string[] {
  const items = { ...state.items }
  const tipFor: string[] = []
  for (const id of itemIds) {
    const stat = { ...(items[id] ?? blank()) }
    if (correct) {
      stat.right += 1
      stat.debt = Math.max(0, stat.debt - 1)
    } else {
      stat.wrong += 1
      stat.debt = Math.min(6, stat.debt + 2)
      if (stat.wrong % CONFUSE_EVERY === 0) tipFor.push(id)
    }
    items[id] = stat
  }
  commit({ ...state, items, lastStudyAt: Date.now() })
  return tipFor
}

/** 点词看了释义：悄悄记入个人补漏。 */
export function recordTap(itemIds: string[]) {
  if (!itemIds.length) return
  const items = { ...state.items }
  for (const id of itemIds) {
    const stat = { ...(items[id] ?? blank()) }
    stat.taps += 1
    stat.debt = Math.min(6, stat.debt + 1)
    items[id] = stat
  }
  commit({ ...state, items })
}

export function completeLesson(n: number) {
  const previous = state.done[n]
  const now = Date.now()
  commit({
    ...state,
    done: { ...state.done, [n]: { at: now, times: (previous?.times ?? 0) + 1 } },
    lastStudyAt: now,
    resume: null,
  })
}

export function setResume(lesson: number, step: number) {
  if (state.resume?.lesson === lesson && state.resume.step === step) return
  commit({ ...state, resume: { lesson, step } })
}

export function touchStudy() {
  commit({ ...state, lastStudyAt: Date.now() })
}

export function setTheme(theme: Theme) {
  commit({ ...state, theme })
}
