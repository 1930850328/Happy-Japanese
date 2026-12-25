import { ArrowRight, Volume2 } from 'lucide-react'
import { use, useState, type CSSProperties, type ElementType, type ReactNode } from 'react'

import type { LevelCounts, MasteryLevel } from '../engine/index.ts'
import { LEVEL_LABEL } from '../ui/labels.ts'
import { sessionUrl } from '../ui/sessionParams.ts'
import { speakJa } from '../utils/speech.ts'
import { AutoNextContext } from './exercises/autoNext.ts'
import { Link } from './Link.tsx'

/** 日文文本：标 lang，让系统选对日文字形。 */
export function Ja({ as: Tag = 'span', className = '', serif = false, children }: { as?: ElementType; className?: string; serif?: boolean; children: ReactNode }) {
  return <Tag lang="ja" className={`${serif ? 'st-ja-serif' : 'st-ja'} ${className}`}>{children}</Tag>
}

/** 可选朗读。设备没有日语语音时按钮变淡，不弹错。 */
export function SpeakButton({ text, label = '听一下发音' }: { text: string; label?: string }) {
  const [silent, setSilent] = useState(false)
  const { hold } = use(AutoNextContext)
  const hint = silent ? '这台设备没有日语语音' : label
  return (
    <button type="button" data-quiet className={`st-icon-btn ${silent ? 'is-silent' : ''}`} aria-label={hint} title={hint}
      onClick={() => { hold(); void speakJa(text).then((ok) => setSilent(!ok)) }}>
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

/** 三档计数，都是数出来的，不做估算。 */
export function MasteryCounts({ counts, explain = false }: { counts: LevelCounts; explain?: boolean }) {
  const items = [
    { level: 'seen_today', noteZh: '认得过一次' },
    { level: 'next_day', noteZh: '隔了夜又认得' },
    { level: 'solid', noteZh: '隔两周还认得' },
  ] as const
  return (
    <dl className="st-mastery">
      {items.map(({ level, noteZh }) => (
        <div key={level} className={counts[level] > 0 ? `is-${level}` : ''}><dt>{LEVEL_LABEL[level]}</dt><dd>{counts[level]}</dd>{explain && <dd className="is-note">{noteZh}</dd>}</div>
      ))}
    </dl>
  )
}

/** 引擎认为该提醒时才有内容；只是一句话，不拦人。 */
export const RestTip = ({ text }: { text: string | null }) => text && <p className="st-rest" role="note">{text}</p>

export function BaselineOffer() {
  return (
    <Link className="st-offer" to={sessionUrl('baseline')}>
      <span><b>跟学之前的自己比一比</b>再答一次那 3 句话</span><ArrowRight size={20} aria-hidden />
    </Link>
  )
}

export interface TabItem<T extends string | number> {
  value: T
  label: string
  note?: string
}

/** 单选切换条。tabs 等分宽度，红线按第几格滑过去。 */
export function Segmented<T extends string | number>({ items, value, onChange, label, variant = 'tabs' }: {
  items: readonly TabItem<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  variant?: 'tabs' | 'pills'
}) {
  return (
    <div className={`st-${variant}`} role="group" aria-label={label} style={{ '--n': items.length, '--at': items.findIndex((item) => item.value === value) } as CSSProperties}>
      {items.map((item) => (
        <button key={item.value} type="button" aria-pressed={item.value === value} onClick={() => onChange(item.value)}>
          <span>{item.label}</span>
          {item.note && <small>{item.note}</small>}
        </button>
      ))}
    </div>
  )
}
