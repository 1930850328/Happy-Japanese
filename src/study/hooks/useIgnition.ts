import { useEffect, useMemo, useState } from 'react'

import { feel, prefersReducedMotion } from '../ui/feel.ts'

/** 已经看着它亮起来过的字。只影响要不要再放一遍动画，丢了也没关系，所以不进存档。 */
const STORAGE_KEY = 'happy-japanese.study.lamps-seen.v1'

function readSeen(): Set<string> {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')
    return new Set(Array.isArray(saved) ? saved : [])
  } catch {
    return new Set()
  }
}

function markSeen(ids: readonly string[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...new Set([...readSeen(), ...ids])]))
  } catch {
    // 存不下，下次就再亮一遍。
  }
}

const START_MS = 520
/** 一个一个亮；一口气亮很多时加快，全程不超过两秒。 */
const gapOf = (count: number) => Math.min(210, 1900 / Math.max(1, count))
const MAX_NOTES = 12

export interface Ignition {
  /** 刚学会、还没看过它亮起来的字。 */
  freshCount: number
  /** 到这一刻为止亮了几个，跟着动画往上数。 */
  shown: number
  /** 刚把最后一个点亮，数字落定。 */
  settled: boolean
  /** 这个字等多久亮；早就亮着的返回 undefined。 */
  delayOf(id: string): number | undefined
}

/** 把新学会的字依次点亮，声音和震动对着拍子。litIds 按表里的顺序传入。 */
export function useIgnition(litIds: readonly string[]): Ignition {
  const [fresh] = useState<readonly string[]>(() => {
    const seen = readSeen()
    return litIds.filter((id) => !seen.has(id))
  })
  const [done, setDone] = useState(() => (prefersReducedMotion() ? fresh.length : 0))
  useEffect(() => {
    if (fresh.length === 0) return
    markSeen(fresh)
    if (prefersReducedMotion()) {
      feel('light')
      return
    }
    const gap = gapOf(fresh.length)
    const every = Math.ceil(fresh.length / MAX_NOTES)
    const timers = fresh.map((_, at) => window.setTimeout(() => {
      setDone(at + 1)
      if (at % every === 0) feel('light', { step: at / every })
    }, START_MS + at * gap))
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [fresh])
  const order = useMemo(() => new Map(fresh.map((id, at) => [id, START_MS + at * gapOf(fresh.length)])), [fresh])
  return { freshCount: fresh.length, shown: litIds.length - fresh.length + done, settled: fresh.length > 0 && done === fresh.length, delayOf: (id) => order.get(id) }
}
