import { useState } from 'react'

import type { KanaMiniReadExercise } from '../../engine/index.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { Dock, DockButton } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'

/** 标出今天刚学的字；拗音先于单字匹配。 */
function Marked({ text, chars }: { text: string; chars: readonly string[] }) {
  if (chars.length === 0) return text
  const pattern = new RegExp(`(${[...chars].sort((a, b) => b.length - a.length).join('|')})`)
  return text.split(pattern).map((part, index) => (index % 2 === 1 ? <mark key={index}>{part}</mark> : part))
}

/** 课末小读：先自己读，点开才对意思。不计分。 */
export function KanaMiniRead({ exercise, onAnswer, onNext }: ExerciseProps<KanaMiniReadExercise>) {
  const [opened, setOpened] = useState<readonly string[]>([])
  const elapsed = useReactionTimer()
  const left = exercise.lines.length - opened.length
  return (
    <>
      <div className="st-body is-centered">
        <p className="st-prompt">{exercise.promptZh}</p>
        <ul className="st-mini">
          {exercise.lines.map((line) => {
            const isOpen = opened.includes(line.id)
            return (
              <li key={line.id} className={isOpen ? 'is-open' : ''}>
                <button type="button" aria-expanded={isOpen} disabled={isOpen} onClick={() => setOpened([...opened, line.id])}>
                  <Ja serif><Marked text={line.ja} chars={exercise.newChars} /></Ja>
                  <span>{isOpen ? line.zh : '点开看意思'}</span>
                </button>
                {isOpen && <SpeakButton text={line.ja} />}
              </li>
            )
          })}
        </ul>
      </div>
      <Dock>
        <DockButton enter disabled={left > 0} onClick={() => { onAnswer({ correct: true, rtMs: elapsed() }); onNext() }}>
          {left > 0 ? `还有 ${left} 句没点开` : '都读过了，继续'}
        </DockButton>
      </Dock>
    </>
  )
}
