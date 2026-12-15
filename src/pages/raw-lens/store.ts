/**
 * Known Map：一张跨「生肉流 / 透镜」共用、存在 localStorage 里的已知图谱。
 * 眼镜会不会变淡，全看这张图。
 */
import { useSyncExternalStore } from 'react'

import type { ChannelId } from './corpus'
import { CORE_GLUE_KEYS } from './lexicon'

export const MASTER_LEVEL = 3
const STORAGE_KEY = 'rawlens.state.v1'

export type ItemState = {
  /** 熟悉度 0–3：每裸读一次 +1，到 3 彻底褪色。 */
  lv: number
  /** 用户在图谱面板里手动拨的开关。 */
  manual?: boolean
  /** 欠账：点开过，等回流。 */
  debt?: boolean
}

export type ChannelStat = { units: number; assisted: number; sentences: number }

export type LensTheme = 'day' | 'night'

export type LensState = {
  v: 1
  onboarded: boolean
  /** 走完过「片假名 30 词破译」。 */
  kataDone: boolean
  theme: LensTheme
  items: Record<string, ItemState>
  stats: Record<ChannelId, ChannelStat>
  passed: string[]
}

const EMPTY_STAT: ChannelStat = { units: 0, assisted: 0, sentences: 0 }

function initialState(): LensState {
  return {
    v: 1,
    onboarded: false,
    kataDone: false,
    theme: 'day',
    items: {},
    stats: { tweet: { ...EMPTY_STAT }, anime: { ...EMPTY_STAT }, game: { ...EMPTY_STAT }, novel: { ...EMPTY_STAT } },
    passed: [],
  }
}

function load(): LensState {
  const base = initialState()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return base
    const parsed = JSON.parse(raw) as Partial<LensState> | null
    if (!parsed || parsed.v !== 1) return base
    return {
      ...base,
      onboarded: parsed.onboarded === true,
      kataDone: parsed.kataDone === true,
      theme: parsed.theme === 'night' ? 'night' : 'day',
      items: parsed.items && typeof parsed.items === 'object' ? parsed.items : {},
      stats: { ...base.stats, ...(parsed.stats ?? {}) },
      passed: Array.isArray(parsed.passed) ? parsed.passed.filter((id) => typeof id === 'string') : [],
    }
  } catch {
    return base
  }
}

let state: LensState = load()
const listeners = new Set<() => void>()

function commit(next: LensState) {
  state = next
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* 隐私模式存不了也不影响本次阅读。 */
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function snapshot() {
  return state
}

export function useLensState(): LensState {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

export function getLensState(): LensState {
  return state
}

/* ------------------------------------------------------------------ */
/* 读：熟悉度                                                          */
/* ------------------------------------------------------------------ */

export type Preview = 'mine' | 'novice' | 'veteran'

export type KnownView = {
  /** 0 = 全新，3 = 彻底褪色。 */
  level: (key: string | undefined) => number
  known: (key: string | undefined) => boolean
}

export function levelOf(items: Record<string, ItemState>, key: string): number {
  const item = items[key]
  if (!item) return 0
  if (item.manual === true) return MASTER_LEVEL
  if (item.manual === false) return 0
  return Math.max(0, Math.min(MASTER_LEVEL, item.lv))
}

export function makeView(items: Record<string, ItemState>, preview: Preview = 'mine'): KnownView {
  const level = (key: string | undefined) => {
    if (!key) return MASTER_LEVEL
    if (preview === 'novice') return 0
    if (preview === 'veteran') return MASTER_LEVEL
    return levelOf(items, key)
  }
  return { level, known: (key) => level(key) >= MASTER_LEVEL }
}

/* ------------------------------------------------------------------ */
/* 写                                                                  */
/* ------------------------------------------------------------------ */

function patchItems(patch: (items: Record<string, ItemState>) => void) {
  const items = { ...state.items }
  patch(items)
  commit({ ...state, items })
}

/** 破冰结束。learned = 走完了 12 胶水（跳过则不写入）。 */
export function finishIcebreaker(learned: boolean) {
  const items = { ...state.items }
  if (learned) {
    for (const key of CORE_GLUE_KEYS) items[key] = { ...items[key], lv: MASTER_LEVEL, debt: false }
  }
  commit({ ...state, onboarded: true, items })
}

/** 片假名破译里过完一组：这组词写进图谱。finished = 整套走完。 */
export function learnKatakana(keys: string[], finished: boolean) {
  const items = { ...state.items }
  for (const key of keys) items[key] = { lv: MASTER_LEVEL, debt: false }
  commit({ ...state, items, kataDone: state.kataDone || finished })
}

export function replayIcebreaker() {
  commit({ ...state, onboarded: false })
}

export function setTheme(theme: LensTheme) {
  commit({ ...state, theme })
}

/** 图谱面板里的手动开关。 */
export function toggleItem(key: string) {
  patchItems((items) => {
    const known = levelOf(items, key) >= MASTER_LEVEL
    items[key] = known ? { lv: 0, manual: false } : { lv: MASTER_LEVEL, manual: true }
  })
}

/** 点开看了解释：进欠账池，熟悉度打回 1 以下。 */
export function recordClicks(keys: string[]) {
  if (keys.length === 0) return
  patchItems((items) => {
    for (const key of keys) {
      const lv = Math.min(levelOf(items, key), 1)
      items[key] = { lv, debt: true }
    }
  })
}

export type PassRecord = {
  id: string
  channel: ChannelId
  /** 本句里没点过、且不是高危的键。 */
  cleanKeys: string[]
  units: number
  assisted: number
}

/** 切过一句：没点过的普通项各记一次熟悉。 */
export function recordPass(record: PassRecord) {
  const items = { ...state.items }
  for (const key of record.cleanKeys) {
    const current = items[key]
    if (current?.manual !== undefined) {
      if (current.debt) items[key] = { ...current, debt: false }
      continue
    }
    items[key] = { lv: Math.min(MASTER_LEVEL, (current?.lv ?? 0) + 1), debt: false }
  }
  const stat = state.stats[record.channel] ?? EMPTY_STAT
  const stats = {
    ...state.stats,
    [record.channel]: {
      units: stat.units + record.units,
      assisted: stat.assisted + Math.min(record.assisted, record.units),
      sentences: stat.sentences + 1,
    },
  }
  const passed = state.passed.includes(record.id) ? state.passed : [...state.passed, record.id]
  commit({ ...state, items, stats, passed })
}

/** 「指给我看」的结果：答对才允许高危项退潮。 */
export function resolveProbe(keys: string[], correct: boolean) {
  if (keys.length === 0) return
  patchItems((items) => {
    for (const key of keys) {
      items[key] = correct ? { lv: MASTER_LEVEL, debt: false } : { lv: 0, debt: true }
    }
  })
}

export function forgetPassed(ids: string[]) {
  const drop = new Set(ids)
  commit({ ...state, passed: state.passed.filter((id) => !drop.has(id)) })
}

export function resetKnownMap() {
  commit({ ...initialState(), onboarded: state.onboarded, kataDone: state.kataDone, theme: state.theme })
}

/* ------------------------------------------------------------------ */
/* 裸读率                                                              */
/* ------------------------------------------------------------------ */

/** 裸读率 = 没点开就读过去的块 ÷ 读过的全部块。还没读过返回 null。 */
export function nakedRate(stat: ChannelStat): number | null {
  if (stat.units <= 0) return null
  return Math.round(((stat.units - stat.assisted) / stat.units) * 100)
}

export function totalStat(stats: Record<ChannelId, ChannelStat>): ChannelStat {
  return Object.values(stats).reduce(
    (sum, stat) => ({
      units: sum.units + stat.units,
      assisted: sum.assisted + stat.assisted,
      sentences: sum.sentences + stat.sentences,
    }),
    { ...EMPTY_STAT },
  )
}
