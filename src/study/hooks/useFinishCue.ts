import { useEffect } from 'react'

import { feel } from '../ui/feel.ts'

/** 做完一节的收尾音。fresh：先等这几个字亮完；enabled 为假时不响。 */
export function useFinishCue(fresh: number, enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const timer = window.setTimeout(() => feel('finish'), fresh > 0 ? 760 + Math.min(1900, fresh * 210) : 260)
    return () => window.clearTimeout(timer)
  }, [fresh, enabled])
}
