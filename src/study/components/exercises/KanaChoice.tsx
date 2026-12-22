import { useState } from 'react'

import { contentRepo, type KanaChoiceExercise } from '../../engine/index.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { ChoiceGrid } from './ChoiceGrid.tsx'
import { ResultDock } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'

export function KanaChoice({ exercise, onAnswer, onNext }: ExerciseProps<KanaChoiceExercise>) {
  const [picked, setPicked] = useState<string | null>(null)
  const elapsed = useReactionTimer()
  const item = contentRepo.kanaByChar.get(exercise.char)
  const correct = picked === exercise.answerId
  return (
    <>
      <div className="st-body is-centered">
        <p className="st-prompt">{exercise.promptZh}</p>
        <div className="st-big-kana">
          <Ja serif>{exercise.char}</Ja>
          {picked !== null && <SpeakButton text={exercise.char} />}
        </div>
        <ChoiceGrid options={exercise.options} answerId={exercise.answerId} picked={picked}
          onPick={(id) => { setPicked(id); onAnswer({ correct: id === exercise.answerId, rtMs: elapsed() }) }} />
      </div>
      {picked !== null && <ResultDock correct={correct} onNext={onNext}>{correct ? undefined : item?.mnemonic_zh}</ResultDock>}
    </>
  )
}
