import { Timer } from 'lucide-react'
import { useEffect, useState } from 'react'

import type { KanaConfusableDuelExercise } from '../../engine/index.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { formatSeconds } from '../../ui/labels.ts'
import { Ja } from '../common.tsx'
import { ChoiceGrid } from './ChoiceGrid.tsx'
import { Reveal, ResultDock } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'

function Stopwatch({ elapsed, stoppedMs, limitMs }: { elapsed: () => number; stoppedMs: number | null; limitMs: number }) {
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (stoppedMs !== null) return
    const timer = window.setInterval(() => setNow(elapsed()), 100)
    return () => window.clearInterval(timer)
  }, [elapsed, stoppedMs])
  const shown = stoppedMs ?? now
  return <span className={`st-stopwatch ${shown > limitMs ? 'is-slow' : ''}`} aria-hidden><Timer size={15} />{formatSeconds(shown)}</span>
}

export function KanaConfusableDuel({ exercise, onAnswer, onNext }: ExerciseProps<KanaConfusableDuelExercise>) {
  const [picked, setPicked] = useState<{ id: string; ms: number } | null>(null)
  const elapsed = useReactionTimer()
  const correct = picked?.id === exercise.answerId
  const isExam = exercise.phase === 'exam'
  const revealed = isExam ? null : picked
  return (
    <>
      <div className="st-body is-centered is-ask">
        <div className="st-duel-head">
          {exercise.isKanjiLookalike ? <span className="st-badge is-amber">假名撞汉字</span> : <span className="st-badge">长得很像</span>}
          {!isExam && <Stopwatch elapsed={elapsed} stoppedMs={picked?.ms ?? null} limitMs={exercise.timeLimitMs} />}
        </div>
        <p className="st-prompt is-strong">{exercise.promptZh}</p>
        <ChoiceGrid silent={isExam} layout="duel" ja options={exercise.options} answerId={exercise.answerId} picked={picked?.id ?? null}
          onPick={(id) => {
            const ms = elapsed()
            setPicked({ id, ms })
            onAnswer({ correct: id === exercise.answerId, rtMs: ms })
          }} />
        {revealed && (
          <Reveal title="怎么分" tone={exercise.isKanjiLookalike ? 'amber' : 'plain'}>
            <p className="st-tip">{exercise.tipZh}</p>
            <ul className="st-contrast-words">
              {exercise.contrastExamples.map((word) => <li key={word.surface}><Ja serif>{word.surface}</Ja><span>{word.meaningZh}</span></li>)}
            </ul>
          </Reveal>
        )}
      </div>
      {revealed && <ResultDock correct={correct} title={correct && revealed.ms <= exercise.timeLimitMs / 2 ? '一眼就认出来了' : undefined} onNext={onNext} />}
    </>
  )
}
