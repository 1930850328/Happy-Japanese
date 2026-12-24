import { useState } from 'react'

import type { ReadingGuidedExercise } from '../../engine/index.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { GENRE_LABEL } from '../../ui/labels.ts'
import { SpeakButton } from '../common.tsx'
import { KanaBreakdown, LinePanel } from '../reading/HelpPanels.tsx'
import { PassageView } from '../reading/PassageView.tsx'
import { Dock, DockButton } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'

const HINT_LABEL = { structure: '假名拆解', restored: '口语还原', translation: '中文译文' } as const
type HintKind = keyof typeof HINT_LABEL

export function ReadingGuided({ exercise, onAnswer, onNext }: ExerciseProps<ReadingGuidedExercise>) {
  const [open, setOpen] = useState<readonly HintKind[]>([])
  /** 只要看过就算，收起来也算。 */
  const [seenMeaning, setSeenMeaning] = useState(false)
  const elapsed = useReactionTimer()
  const toggle = (kind: HintKind) => {
    setOpen(open.includes(kind) ? open.filter((item) => item !== kind) : [...open, kind])
    if (kind !== 'structure') setSeenMeaning(true)
  }
  const hints = exercise.hints.filter((hint) => hint.available && (hint.kind !== 'restored' || exercise.hasRestored))
  return (
    <>
      <div className="st-body">
        <div className="st-reading-head">
          <p className="st-prompt">{exercise.promptZh}</p>
          <SpeakButton text={exercise.lines.map((line) => line.ja).join('／')} label="听全文" />
        </div>
        <h2 className="st-reading-title"><span className="st-badge">{GENRE_LABEL[exercise.genre]}</span>{exercise.titleZh}</h2>
        <PassageView genre={exercise.genre} lines={exercise.lines} />
        {open.includes('structure') && <KanaBreakdown lines={exercise.lines} />}
        {open.includes('restored') && <LinePanel title="完整的标准说法" lines={exercise.lines.map((line) => line.restoredJa)} ja />}
        {open.includes('translation') && <LinePanel title="中文意思" lines={exercise.lines.map((line) => line.zh)} />}
        {exercise.sourceName && <p className="st-fine">出处：<a href={exercise.sourceUrl} target="_blank" rel="noreferrer">{exercise.sourceName}</a></p>}
      </div>
      <Dock>
        <div className="st-hints" role="group" aria-label="卡住了再点">
          {hints.map((hint, index) => (
            <button key={hint.kind} type="button" aria-pressed={open.includes(hint.kind)} onClick={() => toggle(hint.kind)}>
              <small>{index + 1}</small>{HINT_LABEL[hint.kind]}
            </button>
          ))}
        </div>
        <DockButton onClick={() => { onAnswer({ correct: true, rtMs: elapsed(), hintUsed: seenMeaning }); onNext() }}>读完了，考考我</DockButton>
      </Dock>
    </>
  )
}
