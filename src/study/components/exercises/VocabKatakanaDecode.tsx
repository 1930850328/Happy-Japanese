import { ChevronDown } from 'lucide-react'
import { useState } from 'react'

import type { VocabKatakanaDecodeExercise } from '../../engine/index.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { Reveal, ResultDock } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'
import { ExampleSentence, MeaningChoices, WordAnswer } from './vocabShared.tsx'

export function VocabKatakanaDecode({ exercise, onAnswer, onNext }: ExerciseProps<VocabKatakanaDecodeExercise>) {
  const [picked, setPicked] = useState<string | null>(null)
  const [hinted, setHinted] = useState(false)
  const isExam = exercise.phase === 'exam'
  const done = picked !== null && !isExam
  return (
    <>
      <div className="st-body is-ask">
        <p className="st-prompt">{exercise.promptZh}</p>
        <div className="st-paper st-decode">
          <Ja as="p" className={`st-decode-word ${exercise.surface.length > 6 ? 'is-long' : ''}`}>{exercise.surface}</Ja>
          {isExam ? null : hinted || done ? (
            <div className="st-sound">
              <ul>{exercise.soundHint.map((part, index) => <li key={index}><Ja>{part.unit}</Ja><small>{part.unit === 'ー' ? '拉长' : part.unit === 'ッ' ? '停一拍' : part.romajiLabel}</small></li>)}</ul>
              <SpeakButton text={exercise.surface} />
            </div>
          ) : (
            <button type="button" className="st-text-btn" onClick={() => setHinted(true)}>想不起来？拼给我看 <ChevronDown size={16} aria-hidden /></button>
          )}
          <ExampleSentence exercise={exercise} done={done} />
        </div>
        <MeaningChoices exercise={exercise} onAnswer={(answer) => onAnswer({ ...answer, hintUsed: hinted })} onDone={setPicked} />
        {done && (
          <Reveal>
            <WordAnswer exercise={exercise} />
            {exercise.revealOrigin && <p className="st-aha">原词<b>{exercise.revealOrigin}</b></p>}
          </Reveal>
        )}
      </div>
      {done && (
        <ResultDock correct={picked === exercise.answerId} onNext={onNext}>
          {picked === exercise.answerId && hinted ? '这次看了拼读，之后不看再认一次。' : undefined}
        </ResultDock>
      )}
    </>
  )
}
