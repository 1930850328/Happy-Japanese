import { useEffect } from 'react'

import { feel } from '../ui/feel.ts'

/** 做完一节的收尾音。lamps：先等这几盏灯亮完；enabled 为假时不响。 */
export function useFinishCue(lamps: number, enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const timer = window.setTimeout(() => feel('finish'), lamps > 0 ? 760 + Math.min(1900, lamps * 210) : 260)
    return () => window.clearTimeout(timer)
  }, [lamps, enabled])
}
