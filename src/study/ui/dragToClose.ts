import { prefersReducedMotion } from './feel.ts'

/** 拖过这么远，或松手时够快，就算要关。 */
const CLOSE_PX = 90
const CLOSE_SPEED = 0.5

/** 底部弹层往下拖着关。内容滚到顶时才接管，不妨碍正常滚动。返回取消函数。 */
export function dragToClose(sheet: HTMLElement, close: () => void): () => void {
  let start: { x: number; y: number } | null = null
  let last = { y: 0, at: 0, speed: 0 }
  let offset = 0
  let dragging = false

  const onStart = (event: TouchEvent) => {
    // 第二根手指落下：放弃这次拖动。
    if (event.touches.length > 1) return onEnd(event)
    const { clientX: x, clientY: y } = event.touches[0]
    start = { x, y }
    last = { y, at: event.timeStamp, speed: 0 }
  }
  const onMove = (event: TouchEvent) => {
    if (!start || event.touches.length > 1) return
    const { clientX: x, clientY: y } = event.touches[0]
    if (!dragging) {
      const down = y - start.y
      if (down === 0 && x === start.x) return
      // 第一下就定下来：往上、往旁边，或还没滚到顶，都留给浏览器滚动。
      if (down <= Math.abs(x - start.x) || sheet.scrollTop > 0 || !event.cancelable) { start = null; return }
      dragging = true
    }
    event.preventDefault()
    offset = Math.max(0, y - start.y)
    const elapsed = event.timeStamp - last.at
    last = { y, at: event.timeStamp, speed: elapsed > 0 ? (y - last.y) / elapsed : last.speed }
    sheet.style.transition = 'none'
    sheet.style.translate = `0 ${offset}px`
  }
  const onEnd = (event: TouchEvent) => {
    if (!dragging) { start = null; return }
    // 停了一会儿才松手，不算甩。
    const speed = event.timeStamp - last.at < 80 ? last.speed : 0
    const shouldClose = event.type === 'touchend' && (offset > CLOSE_PX || (offset > 24 && speed > CLOSE_SPEED))
    start = null
    dragging = false
    offset = 0
    // 关：从手指停下的地方接着往下滑；不关：滑回原位。
    if (shouldClose) return close()
    sheet.style.transition = prefersReducedMotion() ? 'none' : 'translate 180ms cubic-bezier(0.2, 0.8, 0.2, 1)'
    sheet.style.translate = '0 0'
  }
  sheet.addEventListener('touchstart', onStart, { passive: true })
  sheet.addEventListener('touchmove', onMove, { passive: false })
  sheet.addEventListener('touchend', onEnd)
  sheet.addEventListener('touchcancel', onEnd)
  return () => {
    sheet.removeEventListener('touchstart', onStart)
    sheet.removeEventListener('touchmove', onMove)
    sheet.removeEventListener('touchend', onEnd)
    sheet.removeEventListener('touchcancel', onEnd)
  }
}
