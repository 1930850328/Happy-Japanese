import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

/**
 * 按住 delay 毫秒才触发、松手立刻消失的「核对」手势。
 * 返回 active 和一组绑定到目标元素上的指针事件。
 */
export function useHold(delay = 400) {
  const [active, setActive] = useState(false)
  const timer = useRef<number | null>(null)
  const origin = useRef<{ x: number; y: number } | null>(null)

  const clear = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
    origin.current = null
    setActive(false)
  }, [])

  const start = useCallback(
    (point?: { x: number; y: number }) => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      origin.current = point ?? null
      timer.current = window.setTimeout(() => {
        timer.current = null
        setActive(true)
      }, delay)
    },
    [delay],
  )

  /** 手指滑走（准备切句）就取消。 */
  const move = useCallback(
    (point: { x: number; y: number }) => {
      const from = origin.current
      if (!from) return
      if (Math.abs(point.x - from.x) > 10 || Math.abs(point.y - from.y) > 10) clear()
    },
    [clear],
  )

  useEffect(() => clear, [clear])

  return { active, start, move, clear }
}

type TapEvent = {
  target: EventTarget
  timeStamp: number
  clientX: number
  clientY: number
  stopPropagation: () => void
  preventDefault: () => void
}

/**
 * 句子上的「长按 / 双击 = X 光」。
 * 双击自己数（320ms 内在同一处连点两下），不依赖浏览器的 dblclick：
 * 第一下已经把词原地展开、版面动了，第二下常常落在别的元素上。
 * 快速连点两个不同的词不算双击。enabled = false 时整个手势关闭（「指给我看」答题中）。
 */
export function useXrayGesture(onTrigger: () => void, enabled = true, delay = 480) {
  const timer = useRef<number | null>(null)
  const fired = useRef(false)
  const lastTap = useRef({ at: 0, x: 0, y: 0 })
  const origin = useRef<{ x: number; y: number } | null>(null)

  const cancel = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
  }, [])

  useEffect(() => cancel, [cancel])

  return {
    onPointerDown: (event: ReactPointerEvent) => {
      fired.current = false
      origin.current = { x: event.clientX, y: event.clientY }
      cancel()
      if (!enabled) return
      timer.current = window.setTimeout(() => {
        timer.current = null
        fired.current = true
        onTrigger()
      }, delay)
    },
    onPointerMove: (event: ReactPointerEvent) => {
      const from = origin.current
      if (from && (Math.abs(event.clientX - from.x) > 10 || Math.abs(event.clientY - from.y) > 10)) cancel()
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onClickCapture: (event: TapEvent) => {
      if (fired.current) {
        // 长按已经触发，吞掉紧随其后的那次 click。
        fired.current = false
        event.stopPropagation()
        event.preventDefault()
        return
      }
      // 折叠按钮上的连点不算双击。
      if (!enabled || (event.target instanceof Element && event.target.closest('button'))) return
      const previous = lastTap.current
      lastTap.current = { at: event.timeStamp, x: event.clientX, y: event.clientY }
      const gap = event.timeStamp - previous.at
      const near = Math.abs(event.clientX - previous.x) < 24 && Math.abs(event.clientY - previous.y) < 24
      if (previous.at > 0 && gap < 320 && near) {
        lastTap.current = { at: 0, x: 0, y: 0 }
        event.stopPropagation()
        onTrigger()
      }
    },
  }
}
