import { useState } from 'react'

import type { KanaWordFillExercise } from '../../engine/index.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { ChoiceGrid } from './ChoiceGrid.tsx'
import { ResultDock } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'

export function KanaWordFill({ exercise, onAnswer, onNext }: ExerciseProps<KanaWordFillExercise>) {
  const [picked, setPicked] = useState<string | null>(null)
  const elapsed = useReactionTimer()
  const correct = picked === exercise.answerId
  return (
    <>
      <div className="st-body is-centered">
        <p className="st-prompt">把缺的假名补上</p>
        <div className="st-paper st-fill">
          <p className="st-fill-meaning">{exercise.meaningZh}</p>
          <Ja serif as="p" className={`st-fill-word ${exercise.surface.length > 5 ? 'is-long' : ''}`}>
            {exercise.cells.map((cell, index) =>
              cell.isBlank ? (
                <span key={index} className={`st-blank ${picked === null ? '' : 'is-filled'}`} aria-label={picked === null ? '空格' : undefined}>
                  {picked === null ? '?' : cell.text}
                </span>
              ) : (
                <span key={index}>{cell.text}</span>
              ),
            )}
          </Ja>
          <p className="st-fill-foot">
            {picked !== null && <><span>{exercise.romaji}</span><SpeakButton text={exercise.surface} /></>}
          </p>
        </div>
        <ChoiceGrid ja options={exercise.options} answerId={exercise.answerId} picked={picked}
          onPick={(id) => { setPicked(id); onAnswer({ correct: id === exercise.answerId, rtMs: elapsed() }) }} />
      </div>
      {picked !== null && (
        <ResultDock correct={correct} onNext={onNext}>{correct ? undefined : <>这里是「<Ja>{exercise.answerChar}</Ja>」：<Ja>{exercise.surface}</Ja></>}</ResultDock>
      )}
    </>
  )
}
