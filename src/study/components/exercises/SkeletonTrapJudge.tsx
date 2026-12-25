import { useState } from 'react'

import type { SkeletonTrapJudgeExercise } from '../../engine/index.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { SpeakButton } from '../common.tsx'
import { ChoiceGrid } from './ChoiceGrid.tsx'
import { Reveal, ResultDock } from './Dock.tsx'
import { EvidenceSentence } from './EvidenceSentence.tsx'
import type { ExerciseProps } from './types.ts'

export function SkeletonTrapJudge({ exercise, onAnswer, onNext }: ExerciseProps<SkeletonTrapJudgeExercise>) {
  const [picked, setPicked] = useState<string | null>(null)
  const elapsed = useReactionTimer()
  const done = picked !== null
  const correct = picked === exercise.answerId
  return (
    <>
      <div className="st-body is-ask">
        <p className="st-prompt is-strong">{exercise.promptZh}</p>
        <div className="st-paper st-sentence-card">
          <EvidenceSentence segments={exercise.segments} targets={exercise.targetSegmentIndexes} revealed={done} />
          {done && <div className="st-sentence-foot"><p>关键在红色的字</p><SpeakButton text={exercise.ja} /></div>}
        </div>
        <ChoiceGrid layout="list" options={exercise.options} answerId={exercise.answerId} picked={picked}
          onPick={(id) => { setPicked(id); onAnswer({ correct: id === exercise.answerId, rtMs: elapsed() }) }} />
        {done && (
          <Reveal tone="amber" title="真相">
            <p>{exercise.kanjiOnlyTrapZh}</p>
            <p className="st-fine">{exercise.plainZh}</p>
          </Reveal>
        )}
      </div>
      {done && <ResultDock correct={correct} title={correct ? '没被汉字骗到' : '被汉字骗了一次，下次就认得了'} onNext={onNext} />}
    </>
  )
}
