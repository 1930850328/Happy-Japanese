import { use, useState, type ReactNode } from 'react'

import type { EvidenceFields, ExercisePhase, MeaningStep } from '../../engine/index.ts'
import type { AnswerInput } from '../../hooks/useStudyStore.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { feel } from '../../ui/feel.ts'
import { LiftContext } from '../../ui/lift.ts'
import { SpeakButton } from '../common.tsx'
import { ChoiceGrid } from './ChoiceGrid.tsx'
import { Dock, DockButton, ResultDock } from './Dock.tsx'
import { EvidenceSentence } from './EvidenceSentence.tsx'
import { useEvidence } from './useEvidence.ts'

interface Question extends EvidenceFields {
  phase: ExercisePhase
  promptZh: string
  questionZh: string
  ja: string
  zh: string
  meaningStep?: MeaningStep
}

/**
 * 点证据；带 meaningStep 时先判意思，再在同一张句子卡上点依据，两步都对才算对。
 * 考试里两步都不揭晓。
 */
export function EvidenceQuestion({ exercise, verdict, onAnswer, onNext, children }: {
  exercise: Question
  /** 两步都对、依据没点对时，底栏各说什么。 */
  verdict: { right: string; wrongEvidence: string }
  onAnswer: (answer: AnswerInput) => void
  onNext: () => void
  /** 答完后的讲解。 */
  children: ReactNode
}) {
  const { meaningStep } = exercise
  const isExam = exercise.phase === 'exam'
  const lift = use(LiftContext)
  const [picked, setPicked] = useState<number | null>(null)
  const elapsed = useReactionTimer()
  const meaningRight = !meaningStep || picked === meaningStep.correctIndex
  const evidence = useEvidence(exercise, (found) => onAnswer({ correct: found && meaningRight, rtMs: elapsed() }))
  const judging = meaningStep !== undefined && picked === null
  const done = evidence.result !== null && !isExam
  return (
    <>
      <div className="st-body is-ask">
        {meaningStep && (
          <ol className="st-steps">
            <li aria-current={judging ? 'step' : undefined}>1 判意思</li>
            <li aria-current={judging ? undefined : 'step'}>2 点证据</li>
          </ol>
        )}
        <h2 className="st-question">{judging ? meaningStep.promptZh : exercise.questionZh}</h2>
        <div className="st-paper st-sentence-card">
          <EvidenceSentence size={exercise.ja.length > 50 ? 'normal' : 'large'} segments={exercise.segments} targets={exercise.targetSegmentIndexes}
            selected={evidence.selected} revealed={done} onToggle={judging ? undefined : evidence.toggle} />
          {done && (
            <div className="st-sentence-foot">
              <p>{exercise.zh.split('／').map((line, index) => <span key={index}>{line}<br /></span>)}</p>
              <SpeakButton text={exercise.ja} />
            </div>
          )}
        </div>
        {judging ? (
          <ChoiceGrid layout="list" options={meaningStep.options.map((text, index) => ({ id: String(index), text }))}
            answerId={String(meaningStep.correctIndex)} picked={null} onPick={(id) => {
              lift?.capture()
              setPicked(Number(id))
              feel(isExam ? 'select' : Number(id) === meaningStep.correctIndex ? 'right' : 'wrong')
            }} />
        ) : !done && (
          <div className="st-step-two">
            {meaningStep && !isExam && (
              <p className={`st-meaning ${meaningRight ? 'is-right' : 'is-wrong'}`} role="status">
                <b>{meaningRight ? '意思对了' : '其实是'}</b>{meaningStep.options[meaningStep.correctIndex]}
              </p>
            )}
            <p className="st-prompt">{exercise.promptZh}{evidence.needed > 1 && `（连着的 ${evidence.needed} 小块都要点）`}</p>
          </div>
        )}
        {done && children}
      </div>
      {done ? (
        <ResultDock correct={evidence.result === true && meaningRight} onNext={onNext}
          title={!evidence.result ? verdict.wrongEvidence : meaningRight ? verdict.right : '证据找对了，意思刚才看反了'} />
      ) : !judging && (
        <Dock><DockButton key="confirm" disabled={evidence.selected.length === 0 || evidence.result !== null} onClick={evidence.confirm}>确认证据</DockButton></Dock>
      )}
    </>
  )
}
