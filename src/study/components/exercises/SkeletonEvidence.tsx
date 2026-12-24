import type { SkeletonEvidenceExercise } from '../../engine/index.ts'
import { Reveal } from './Dock.tsx'
import { EvidenceQuestion } from './EvidenceQuestion.tsx'
import type { ExerciseProps } from './types.ts'

const VERDICT = { right: '就是这里', wrongEvidence: '证据在红色的地方' }

export function SkeletonEvidence({ exercise, onAnswer, onNext }: ExerciseProps<SkeletonEvidenceExercise>) {
  return (
    <EvidenceQuestion exercise={exercise} verdict={VERDICT} onAnswer={onAnswer} onNext={onNext}>
      <Reveal title={`答案：${exercise.answerZh}`}><p>{exercise.plainZh}</p></Reveal>
      {exercise.kanjiOnlyTrapZh && <Reveal tone="amber" title="汉字错觉点破"><p>{exercise.kanjiOnlyTrapZh}</p></Reveal>}
    </EvidenceQuestion>
  )
}
