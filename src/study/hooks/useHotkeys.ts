import { useEffect, useEffectEvent } from 'react'

/** 桌面物理键盘。返回 true 表示已处理，会阻止默认行为（避免同一下回车又点到按钮）。 */
export function useHotkeys(handler: (key: string) => boolean) {
  const onKey = useEffectEvent(handler)
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.repeat) return
      if (onKey(event.key)) event.preventDefault()
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])
}
