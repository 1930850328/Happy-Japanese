import { dayKey, exportProgressJson, type UserProgressState } from '../engine/index.ts'

/** 把进度存成文件，全程在本机完成，不上传。 */
export function downloadProgress(progress: UserProgressState) {
  const url = URL.createObjectURL(new Blob([exportProgressJson(progress)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `日语只读课-进度-${dayKey(Date.now())}.json`
  document.body.append(link)
  link.click()
  link.remove()
  // 有些手机浏览器要过一会儿才真正读取。
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
