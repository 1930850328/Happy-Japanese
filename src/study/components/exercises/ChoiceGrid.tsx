import type { ChoiceOption } from '../../engine/index.ts'
import { useHotkeys } from '../../hooks/useHotkeys.ts'

/** 点一下就判分的选项组；桌面可按 1–4。 */
export function ChoiceGrid({ options, answerId, picked, onPick, layout = 'grid', ja = false, silent = false }: {
  options: readonly ChoiceOption[]
  answerId: string
  picked: string | null
  onPick: (id: string) => void
  layout?: 'grid' | 'list' | 'duel'
  ja?: boolean
  /** 考试：只显示选了哪个，不揭晓对错。 */
  silent?: boolean
}) {
  useHotkeys((key) => {
    const option = options[Number(key) - 1]
    if (picked !== null || !option) return false
    onPick(option.id)
    return true
  })
  const stateOf = (id: string) => (picked === null ? '' : silent ? (id === picked ? 'is-chosen' : 'is-dim') : id === answerId ? (id === picked ? 'is-answer is-hit' : 'is-answer') : id === picked ? 'is-picked-wrong' : 'is-dim')
  return (
    <div className={`st-choices is-${layout}`}>
      {options.map((option) => (
        <button key={option.id} type="button" className={`st-choice ${stateOf(option.id)} ${option.text.length > 5 ? 'is-long' : ''}`}
          disabled={picked !== null} lang={ja ? 'ja' : undefined} onClick={() => onPick(option.id)}>
          {option.text}
        </button>
      ))}
    </div>
  )
}
