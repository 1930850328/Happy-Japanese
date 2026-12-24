import { useState } from 'react'

import type { ExercisePhase, VocabExerciseFields } from '../../engine/index.ts'
import type { AnswerInput } from '../../hooks/useStudyStore.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { ChoiceGrid } from './ChoiceGrid.tsx'

/** 例句，高亮目标词；答完补上译文。 */
export function ExampleSentence({ exercise, done, large = false }: { exercise: VocabExerciseFields; done: boolean; large?: boolean }) {
  const { exampleJa, highlight } = exercise
  return (
    <div className={`st-example ${large ? 'is-large' : ''}`}>
      <Ja serif as="p">{exampleJa.slice(0, highlight.start)}<mark>{exampleJa.slice(highlight.start, highlight.end)}</mark>{exampleJa.slice(highlight.end)}</Ja>
      {done && <div className="st-sentence-foot"><p>{exercise.reveal.exampleZh}</p><SpeakButton text={exampleJa} /></div>}
    </div>
  )
}

/** 揭晓：读音与意思。 */
export function WordAnswer({ exercise }: { exercise: VocabExerciseFields }) {
  const { readingKana, romaji, meaningZh } = exercise.reveal
  return (
    <p className="st-word-answer">
      <Ja serif>{exercise.surface}</Ja>
      <span>{readingKana !== exercise.surface && <Ja>{readingKana} · </Ja>}{romaji}</span>
      <b>{meaningZh}</b>
    </p>
  )
}

export function MeaningChoices({ exercise, onAnswer, onDone }: {
  exercise: VocabExerciseFields & { phase: ExercisePhase }
  onAnswer: (answer: AnswerInput) => void
  onDone: (picked: string) => void
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const elapsed = useReactionTimer()
  return (
    <ChoiceGrid silent={exercise.phase === 'exam'} layout="list" options={exercise.options} answerId={exercise.answerId} picked={picked}
      onPick={(id) => {
        setPicked(id)
        onAnswer({ correct: id === exercise.answerId, rtMs: elapsed() })
        onDone(id)
      }} />
  )
}
