import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'

import { createLift, LiftContext } from '../ui/lift.ts'

/** 自动换题的瞬间手指可能正按向「继续」，别让这一下落到新题的选项上。 */
const GUARD_MS = 250

/** 顶栏以下的一屏。guard：这一屏是自动翻过来的。 */
export function Stage({ guard = false, children }: { guard?: boolean; children: ReactNode }) {
  const [lift] = useState(createLift)
  // 引用必须稳定：每次渲染都换新的话，底栏出现那一刻 stage 正好是空的。
  const attach = useCallback((element: HTMLElement | null) => lift.attach(element), [lift])
  const shownAt = useRef(0)
  useLayoutEffect(() => { shownAt.current = performance.now() }, [])
  const swallow = (event: MouseEvent) => {
    if (!guard || performance.now() - shownAt.current >= GUARD_MS) return
    event.preventDefault()
    event.stopPropagation()
  }
  return <LiftContext value={lift}><div ref={attach} className="st-stage" onClickCapture={swallow}>{children}</div></LiftContext>
}
