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
  const isExam = exercise.phase === 'exam'
  return (
    <>
      <div className="st-body is-centered is-ask">
        <p className="st-prompt">{exercise.promptZh}</p>
        <div className="st-big-kana">
          {exercise.font ? <Ja className={`st-sign is-${exercise.font}`}><span>{exercise.char}</span></Ja> : <Ja serif>{exercise.char}</Ja>}
          {picked !== null && !isExam && <SpeakButton text={exercise.char} />}
        </div>
        <ChoiceGrid silent={isExam} options={exercise.options} answerId={exercise.answerId} picked={picked}
          onPick={(id) => { setPicked(id); onAnswer({ correct: id === exercise.answerId, rtMs: elapsed() }) }} />
      </div>
      {picked !== null && !isExam && <ResultDock correct={correct} onNext={onNext}>{correct ? undefined : item?.mnemonic_zh}</ResultDock>}
    </>
  )
}
