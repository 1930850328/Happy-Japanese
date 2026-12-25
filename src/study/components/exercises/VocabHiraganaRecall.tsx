import { useState } from 'react'

import type { VocabHiraganaRecallExercise } from '../../engine/index.ts'
import { Ja } from '../common.tsx'
import { Reveal, ResultDock } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'
import { ExampleSentence, MeaningChoices, WordAnswer } from './vocabShared.tsx'

export function VocabHiraganaRecall({ exercise, onAnswer, onNext }: ExerciseProps<VocabHiraganaRecallExercise>) {
  const [picked, setPicked] = useState<string | null>(null)
  const done = picked !== null
  return (
    <>
      <div className="st-body is-ask">
        <p className="st-prompt">{exercise.promptZh}</p>
        <div className="st-paper"><ExampleSentence large exercise={exercise} done={done} /></div>
        <MeaningChoices exercise={exercise} onAnswer={onAnswer} onDone={setPicked} />
        {done && (
          <Reveal>
            <WordAnswer exercise={exercise} />
            {exercise.revealKanji && <p className="st-aha">对应汉字<Ja serif>{exercise.revealKanji}</Ja></p>}
          </Reveal>
        )}
      </div>
      {done && <ResultDock correct={picked === exercise.answerId} onNext={onNext} />}
    </>
  )
}
