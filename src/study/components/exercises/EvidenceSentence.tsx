import type { TextSegment } from '../../engine/index.ts'

/**
 * 一句自然连排的日文，每个小块可点。
 * 用行内 span 而不是 button：button 不能在中间换行，长句会被撑出难看的空隙。
 */
export function EvidenceSentence({ segments, targets, selected = [], revealed, onToggle, size = 'large' }: {
  segments: readonly TextSegment[]
  targets: readonly number[]
  selected?: readonly number[]
  /** 揭晓后点亮正确证据。 */
  revealed: boolean
  /** 不传则只展示。 */
  onToggle?: (index: number) => void
  size?: 'large' | 'normal'
}) {
  const interactive = onToggle !== undefined && !revealed
  return (
    <p className={`st-evidence is-${size}`} lang="ja">
      {segments.map((segment) => {
        if (segment.lineBreak) return <br key={segment.index} />
        const isSelected = selected.includes(segment.index)
        const isTarget = targets.includes(segment.index)
        const state = revealed ? (isTarget ? 'is-evidence' : isSelected ? 'is-not-it' : '') : isSelected ? 'is-selected' : ''
        if (!segment.clickable || !interactive) return <span key={segment.index} className={segment.clickable || isTarget ? `st-seg ${state}` : ''}>{segment.text}</span>
        return (
          <span key={segment.index} role="button" tabIndex={0} aria-pressed={isSelected} className={`st-seg is-tappable ${state}`}
            onClick={() => onToggle(segment.index)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              onToggle(segment.index)
            }}>
            {segment.text}
          </span>
        )
      })}
    </p>
  )
}
