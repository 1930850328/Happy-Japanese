import { prefersReducedMotion } from './feel.ts'

/** 新页面迟迟不来（网慢时在下载代码）就不等了，免得旧页面点不动。 */
const GIVE_UP_MS = 200

let arrive: (() => void) | null = null

/** 新页面已经画好。由外壳在每次换页后调用。 */
export const pageArrived = () => arrive?.()
export const isCrossfading = () => arrive !== null

/** 旧页淡出、新页淡入。返回 false 表示这台设备做不了，照常跳转就好。 */
export function crossfade(navigate: () => void): boolean {
  if (!('startViewTransition' in document) || prefersReducedMotion()) return false
  const transition = document.startViewTransition(() => new Promise<void>((resolve) => {
    const finish = () => {
      window.clearTimeout(timer)
      if (arrive === finish) arrive = null
      resolve()
    }
    const timer = window.setTimeout(finish, GIVE_UP_MS)
    arrive = finish
    navigate()
  }))
  // 连着点两下时前一次会被打断，属于正常情况。
  transition.ready.catch(() => undefined)
  return true
}
