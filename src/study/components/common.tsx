import { Volume2 } from 'lucide-react'
import { useState, type ElementType, type ReactNode } from 'react'

import type { LevelCounts, MasteryLevel } from '../engine/index.ts'
import { LEVEL_LABEL } from '../ui/labels.ts'
import { speakJa } from '../utils/speech.ts'

/** 日文文本：标 lang，让系统选对日文字形。 */
export function Ja({ as: Tag = 'span', className = '', serif = false, children }: { as?: ElementType; className?: string; serif?: boolean; children: ReactNode }) {
  return <Tag lang="ja" className={`${serif ? 'st-ja-serif' : 'st-ja'} ${className}`}>{children}</Tag>
}

/** 可选朗读。设备没有日语语音时按钮变淡，不弹错。 */
export function SpeakButton({ text, label = '听一下发音' }: { text: string; label?: string }) {
  const [silent, setSilent] = useState(false)
  const hint = silent ? '这台设备没有日语语音' : label
  return (
    <button type="button" className={`st-icon-btn ${silent ? 'is-silent' : ''}`} aria-label={hint} title={hint}
      onClick={() => void speakJa(text).then((ok) => setSilent(!ok))}>
      <Volume2 size={20} aria-hidden />
    </button>
  )
}

/** 三段式进度线：稳了 / 隔天还认得 / 今天认过。 */
export function ProgressLine({ counts, label }: { counts: LevelCounts; label: string }) {
  const width = (value: number) => ({ width: `${(value / Math.max(1, counts.total)) * 100}%` })
  return (
    <span className="st-line" role="img" aria-label={`${label}：共 ${counts.total}，稳了 ${counts.solid}，隔天还认得 ${counts.next_day}，今天认过 ${counts.seen_today}`}>
      <span className="st-line-mastered" style={width(counts.solid)} />
      <span className="st-line-familiar" style={width(counts.next_day)} />
      <span className="st-line-learning" style={width(counts.seen_today)} />
    </span>
  )
}

export function LevelTag({ level }: { level: MasteryLevel }) {
  return <span className={`st-level is-${level}`}>{LEVEL_LABEL[level]}</span>
}

export interface TabItem<T extends string | number> {
  value: T
  label: string
  note?: string
}

/** 单选切换条。 */
export function Segmented<T extends string | number>({ items, value, onChange, label, variant = 'tabs' }: {
  items: readonly TabItem<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  variant?: 'tabs' | 'pills'
}) {
  return (
    <div className={`st-${variant}`} role="group" aria-label={label}>
      {items.map((item) => (
        <button key={item.value} type="button" aria-pressed={item.value === value} onClick={() => onChange(item.value)}>
          <span>{item.label}</span>
          {item.note && <small>{item.note}</small>}
        </button>
      ))}
    </div>
  )
}
