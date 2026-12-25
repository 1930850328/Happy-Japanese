import { useState } from 'react'

import { contentRepo, type KanaWordReadExercise } from '../../engine/index.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { ChoiceGrid } from './ChoiceGrid.tsx'
import { ResultDock } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'

/** 整词认读：每个错误选项只读错一个假名，答错时直接指出是哪个。 */
export function KanaWordRead({ exercise, onAnswer, onNext }: ExerciseProps<KanaWordReadExercise>) {
  const [picked, setPicked] = useState<string | null>(null)
  const elapsed = useReactionTimer()
  const correct = picked === exercise.answerId
  const missed = picked === null || correct ? [] : exercise.wrongItemIds[picked].flatMap((id) => contentRepo.kanaById.get(id) ?? [])
  const parts = missed.length > 0 ? exercise.surface.split(missed[0].char) : [exercise.surface]
  return (
    <>
      <div className="st-body is-centered is-ask">
        <p className="st-prompt">{exercise.promptZh}</p>
        <div className="st-word-read">
          <Ja serif as="p" className={`st-fill-word ${exercise.surface.length > 5 ? 'is-long' : ''}`}>
            <span>{parts.flatMap((part, index) => (index === 0 ? [part] : [<mark key={index}>{missed[0].char}</mark>, part]))}</span>
          </Ja>
          <p className="st-word-read-foot">{picked !== null && <><span>{exercise.meaningZh}</span><SpeakButton text={exercise.surface} /></>}</p>
        </div>
        <ChoiceGrid options={exercise.options} answerId={exercise.answerId} picked={picked}
          onPick={(id) => {
            setPicked(id)
            onAnswer({ correct: id === exercise.answerId, rtMs: elapsed(), wrongItemIds: exercise.wrongItemIds[id] })
          }} />
      </div>
      {picked !== null && (
        <ResultDock correct={correct} onNext={onNext}>{missed.map((item) => <span key={item.id}>没认出的是「<Ja>{item.char}</Ja>」：{item.mnemonic_zh}</span>)}</ResultDock>
      )}
    </>
  )
}
