import { create } from 'zustand'

/**
 * 触感：震动 + 很轻的合成音，一处定义，全站共用。
 * 安卓走 Vibration API；iOS 没有它，用系统开关控件自带的轻触反馈顶上（17.4 起，之前的版本只剩声音和按压动画）。
 * 任何一环不支持都安静跳过，不抛错、不打日志。
 */
export type Feel = 'tap' | 'select' | 'right' | 'wrong' | 'light' | 'finish'

interface FeelPrefs {
  vibrate: boolean
  sound: boolean
  /** 答对后停一下，自动进下一题。 */
  autoNext: boolean
}

const STORAGE_KEY = 'happy-japanese.study.feel.v1'

function loadPrefs(): FeelPrefs {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<FeelPrefs> | null
    return { vibrate: saved?.vibrate !== false, sound: saved?.sound !== false, autoNext: saved?.autoNext !== false }
  } catch {
    return { vibrate: true, sound: true, autoNext: true }
  }
}

export const useFeelPrefs = create<FeelPrefs & { toggle(key: keyof FeelPrefs): void }>((set, get) => ({
  ...loadPrefs(),
  toggle: (key) => {
    set({ [key]: !get()[key] })
    const { vibrate, sound, autoNext } = get()
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ vibrate, sound, autoNext }))
    } catch {
      // 存不下就只在这次打开时有效。
    }
  },
}))

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// ---------------------------------------------------------------- 震动

const PATTERN: Record<Feel, number | number[]> = { tap: 8, select: 12, light: 10, right: [14, 46, 24], wrong: [38, 60, 38], finish: [16, 70, 16, 70, 44] }
/** iOS 只有一种固定力度，用次数区分。 */
const IOS_TICKS: Record<Feel, number> = { tap: 1, select: 1, light: 1, right: 2, wrong: 3, finish: 3 }

const hasIosSwitch = () => 'switch' in HTMLInputElement.prototype

function iosTick() {
  const label = document.createElement('label')
  label.style.display = 'none'
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('switch', '')
  label.append(input)
  document.head.append(label)
  label.click()
  label.remove()
}

export const canVibrate = () => typeof navigator.vibrate === 'function' || hasIosSwitch()

function buzz(kind: Feel) {
  if (typeof navigator.vibrate === 'function') navigator.vibrate(PATTERN[kind])
  else if (hasIosSwitch()) for (let at = 0; at < IOS_TICKS[kind]; at += 1) window.setTimeout(iosTick, at * 110)
}

// ---------------------------------------------------------------- 声音

let audio: AudioContext | null = null

function audioContext(): AudioContext | null {
  try {
    if (!audio) {
      // 跟随 iPhone 的静音键，也不打断正在放的音乐。
      const session = (navigator as { audioSession?: { type: string } }).audioSession
      if (session) session.type = 'ambient'
      audio = new AudioContext()
    }
    if (audio.state !== 'running') void audio.resume().catch(() => undefined)
    return audio
  } catch {
    return null
  }
}

/** 一记木琴似的短音：基音加一层很快消失的泛音。 */
function mallet(ctx: AudioContext, frequency: number, { after = 0, length = 0.28, gain = 0.07, bend = 1 } = {}) {
  const at = ctx.currentTime + after
  for (const [ratio, share, span] of [[1, 1, length], [3.9, 0.22, length * 0.3]]) {
    const wave = ctx.createOscillator()
    const volume = ctx.createGain()
    wave.frequency.setValueAtTime(frequency * ratio, at)
    if (bend !== 1) wave.frequency.exponentialRampToValueAtTime(frequency * ratio * bend, at + span)
    volume.gain.setValueAtTime(0.0001, at)
    volume.gain.exponentialRampToValueAtTime(gain * share, at + 0.004)
    volume.gain.exponentialRampToValueAtTime(0.0001, at + span)
    wave.connect(volume).connect(ctx.destination)
    wave.start(at)
    wave.stop(at + span + 0.02)
  }
}

/** 五声音阶，怎么连着响都不刺耳。 */
const SCALE = [523.25, 587.33, 659.25, 783.99, 880]
const note = (step: number) => SCALE[step % 5] * 2 ** Math.min(1, Math.floor(step / 5))

function play(kind: Feel, step: number) {
  const ctx = audioContext()
  if (!ctx) return
  switch (kind) {
    case 'tap': return mallet(ctx, 300, { length: 0.05, gain: 0.035, bend: 0.6 })
    case 'select': return mallet(ctx, 420, { length: 0.07, gain: 0.045, bend: 0.8 })
    case 'light': return mallet(ctx, note(step), { length: 0.7, gain: 0.06 })
    // 连对越多，音越高。
    case 'right':
      mallet(ctx, note(step), { length: 0.22 })
      return mallet(ctx, note(step + 2), { after: 0.085, length: 0.42 })
    case 'wrong': return mallet(ctx, 196, { length: 0.24, gain: 0.08, bend: 0.8 })
    case 'finish': return [0, 2, 3, 5].forEach((at, index) => mallet(ctx, note(at), { after: index * 0.1, length: 0.7, gain: 0.06 }))
  }
}

// ---------------------------------------------------------------- 入口

/** 用户碰过页面之前，浏览器不许震动也不许出声；硬来会在控制台报错。 */
let touched = false
/** 这一次点击里已经给过反馈了。按「同一次点击」算，不按时间算，慢手机上也不会多震一下。 */
let answered = false
const allowed = () => touched && (navigator.userActivation?.hasBeenActive ?? true)

/** step：连对几题，或点亮的第几个字，用来让音高往上走。quiet：只震不响。 */
export function feel(kind: Feel, { step = 0, quiet = false } = {}) {
  if (!allowed()) return
  answered = true
  const { vibrate, sound } = useFeelPrefs.getState()
  try {
    if (vibrate) buzz(kind)
    if (sound && !quiet) play(kind, step)
  } catch {
    // 没有触感也不影响做题。
  }
}

/** 所有按钮和链接的基础手感。听 click 而不是按下，免得滚动页面时乱震。返回取消函数。 */
export function listenForTaps(): () => void {
  let target: Element | null = null
  const unlock = () => { touched = true }
  // 先记下点的是谁：「继续」这类按钮点完就被换掉，等冒泡上来已经不在页面里了。
  const onCapture = (event: MouseEvent) => {
    unlock()
    answered = false
    target = event.target instanceof Element ? event.target.closest('.st-root :is(a, button, summary, [role="button"])') : null
  }
  const onClick = () => {
    // 这一下已经有「答对」「答错」之类更具体的反馈了。
    if (!target || answered) return
    feel('tap', { quiet: target.matches('[data-quiet]') })
  }
  document.addEventListener('click', onCapture, true)
  document.addEventListener('keydown', unlock, true)
  document.addEventListener('click', onClick)
  return () => {
    document.removeEventListener('click', onCapture, true)
    document.removeEventListener('keydown', unlock, true)
    document.removeEventListener('click', onClick)
  }
}
