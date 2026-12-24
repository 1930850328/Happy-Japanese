import type { ReadingSpotCheckExercise } from '../../engine/index.ts'
import { Reveal } from './Dock.tsx'
import { EvidenceQuestion } from './EvidenceQuestion.tsx'
import type { ExerciseProps } from './types.ts'

const VERDICT = { right: '读懂了，而且找得到依据', wrongEvidence: '依据在红色的地方' }

export function ReadingSpotCheck({ exercise, onAnswer, onNext }: ExerciseProps<ReadingSpotCheckExercise>) {
  return (
    <EvidenceQuestion exercise={exercise} verdict={VERDICT} onAnswer={onAnswer} onNext={onNext}>
      <Reveal title={`答案：${exercise.answerZh}`}><p>红色的字就是依据。</p></Reveal>
    </EvidenceQuestion>
  )
}
