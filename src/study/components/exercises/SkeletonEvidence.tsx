import type { SkeletonEvidenceExercise } from '../../engine/index.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { SpeakButton } from '../common.tsx'
import { Dock, DockButton, Reveal, ResultDock } from './Dock.tsx'
import { EvidenceSentence } from './EvidenceSentence.tsx'
import type { ExerciseProps } from './types.ts'
import { useEvidence } from './useEvidence.ts'

export function SkeletonEvidence({ exercise, onAnswer, onNext }: ExerciseProps<SkeletonEvidenceExercise>) {
  const elapsed = useReactionTimer()
  const evidence = useEvidence(exercise, (correct) => onAnswer({ correct, rtMs: elapsed() }))
  const done = evidence.result !== null
  return (
    <>
      <div className="st-body">
        <p className="st-prompt">{exercise.promptZh}{evidence.needed > 1 && `（连着的 ${evidence.needed} 小块都要点）`}</p>
        <h2 className="st-question">{exercise.questionZh}</h2>
        <div className="st-paper st-sentence-card">
          <EvidenceSentence segments={exercise.segments} targets={exercise.targetSegmentIndexes} selected={evidence.selected} revealed={done} onToggle={evidence.toggle} />
          {done && <div className="st-sentence-foot"><p>{exercise.zh}</p><SpeakButton text={exercise.ja} /></div>}
        </div>
        {done && (
          <>
            <Reveal title={`答案：${exercise.answerZh}`}><p>{exercise.plainZh}</p></Reveal>
            {exercise.kanjiOnlyTrapZh && <Reveal tone="amber" title="汉字错觉点破"><p>{exercise.kanjiOnlyTrapZh}</p></Reveal>}
          </>
        )}
      </div>
      {evidence.result === null ? (
        <Dock><DockButton key="confirm" disabled={evidence.selected.length === 0} onClick={evidence.confirm}>确认证据</DockButton></Dock>
      ) : (
        <ResultDock correct={evidence.result} title={evidence.result ? '就是这里' : '证据在红色的地方'} onNext={onNext} />
      )}
    </>
  )
}
