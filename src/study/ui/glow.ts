import type { CSSProperties } from 'react'

import { isKanaLit, levelOf, type UserProgressState } from '../engine/index.ts'
import type { Ignition } from '../hooks/useIgnition.ts'

/** 一个字的样子：记得越牢，纸背透出的光越亮。考试跳过的站没有逐字记录，按中间一档算。 */
export function glowOf(progress: UserProgressState, id: string, { delayOf }: Pick<Ignition, 'delayOf'>): { className: string; style?: CSSProperties } {
  if (!isKanaLit(progress, id)) return { className: '' }
  const level = levelOf(progress, id)
  const glow = level === 'solid' ? 3 : level === 'seen_today' ? 1 : 2
  const delay = delayOf(id)
  return {
    className: `is-lit is-glow-${glow} ${delay === undefined ? '' : 'is-fresh'}`,
    style: delay === undefined ? undefined : ({ '--at': `${Math.round(delay)}ms` } as CSSProperties),
  }
}
