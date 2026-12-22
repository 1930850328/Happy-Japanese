import { useCallback, useEffect, useRef } from 'react'

/** 从题目出现开始计时；返回读数函数。 */
export function useReactionTimer(): () => number {
  const startedAt = useRef<number | null>(null)
  useEffect(() => {
    startedAt.current = performance.now()
  }, [])
  return useCallback(() => (startedAt.current === null ? 0 : Math.round(performance.now() - startedAt.current)), [])
}
