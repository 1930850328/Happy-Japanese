import type { ReadingSpotCheckExercise } from '../../engine/index.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { SpeakButton } from '../common.tsx'
import { Dock, DockButton, Reveal, ResultDock } from './Dock.tsx'
import { EvidenceSentence } from './EvidenceSentence.tsx'
import type { ExerciseProps } from './types.ts'
import { useEvidence } from './useEvidence.ts'

export function ReadingSpotCheck({ exercise, onAnswer, onNext }: ExerciseProps<ReadingSpotCheckExercise>) {
  const elapsed = useReactionTimer()
  const evidence = useEvidence(exercise, (correct) => onAnswer({ correct, rtMs: elapsed() }))
  const done = evidence.result !== null
  return (
    <>
      <div className="st-body">
        <p className="st-prompt">{exercise.promptZh}{evidence.needed > 1 && `（连着的 ${evidence.needed} 小块都要点）`}</p>
        <h2 className="st-question">{exercise.questionZh}</h2>
        <div className="st-paper st-sentence-card">
          <EvidenceSentence size={exercise.ja.length > 50 ? 'normal' : 'large'} segments={exercise.segments} targets={exercise.targetSegmentIndexes}
            selected={evidence.selected} revealed={done} onToggle={evidence.toggle} />
          {done && <div className="st-sentence-foot"><p>{exercise.zh.split('／').map((line, index) => <span key={index}>{line}<br /></span>)}</p><SpeakButton text={exercise.ja} /></div>}
        </div>
        {done && <Reveal title={`答案：${exercise.answerZh}`}><p>红色的字就是依据。</p></Reveal>}
      </div>
      {evidence.result === null ? (
        <Dock><DockButton key="confirm" disabled={evidence.selected.length === 0} onClick={evidence.confirm}>确认证据</DockButton></Dock>
      ) : (
        <ResultDock correct={evidence.result} title={evidence.result ? '读懂了，而且找得到依据' : '依据在红色的地方'} onNext={onNext} />
      )}
    </>
  )
}
