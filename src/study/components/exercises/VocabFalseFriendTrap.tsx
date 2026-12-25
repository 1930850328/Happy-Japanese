import { useState } from 'react'

import type { VocabFalseFriendTrapExercise } from '../../engine/index.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { Reveal, ResultDock } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'
import { ExampleSentence, MeaningChoices } from './vocabShared.tsx'

export function VocabFalseFriendTrap({ exercise, onAnswer, onNext }: ExerciseProps<VocabFalseFriendTrapExercise>) {
  const [picked, setPicked] = useState<string | null>(null)
  const done = picked !== null
  const { flipCard, reveal } = exercise
  return (
    <>
      <div className="st-body is-ask">
        <p className="st-prompt">{exercise.promptZh}</p>
        <div className="st-paper st-friend">
          <Ja serif as="p" className="st-friend-word">{exercise.surface}</Ja>
          {done && <p className="st-friend-reading"><Ja>{reveal.readingKana}</Ja> · {reveal.romaji}<SpeakButton text={exercise.surface} /></p>}
          <ExampleSentence exercise={exercise} done={done} />
        </div>
        <MeaningChoices exercise={exercise} onAnswer={onAnswer} onDone={setPicked} />
        {done && (
          <Reveal tone="amber" title="假朋友反转">
            <div className="st-flip">
              <div className="is-guess"><small>中文以为</small><span>{flipCard.chineseIntuitionZh}</span></div>
              <i aria-hidden>→</i>
              <div className="is-real"><small>日语实际</small><span>{flipCard.realMeaningZh}</span></div>
            </div>
          </Reveal>
        )}
      </div>
      {done && <ResultDock correct={picked === exercise.answerId} title={picked === exercise.trapId ? '这就是中文直觉的陷阱' : undefined} onNext={onNext} />}
    </>
  )
}
