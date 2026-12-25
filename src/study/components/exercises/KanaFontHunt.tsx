import { useState } from 'react'

import type { KanaFontHuntExercise } from '../../engine/index.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { feel } from '../../ui/feel.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { Dock, DockButton, ResultDock } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'

/** 手滑点错一个不算不会。 */
const ALLOWED_MISSES = 1

export function KanaFontHunt({ exercise, onAnswer, onNext }: ExerciseProps<KanaFontHuntExercise>) {
  const [tapped, setTapped] = useState<readonly number[]>([])
  const [result, setResult] = useState<boolean | null>(null)
  const [peeked, setPeeked] = useState(false)
  const elapsed = useReactionTimer()
  const total = exercise.targetIndexes.length
  const found = exercise.targetIndexes.filter((index) => tapped.includes(index)).length

  const finish = (cells: readonly number[]) => {
    const hits = exercise.targetIndexes.filter((index) => cells.includes(index)).length
    const correct = hits === total && cells.length - hits <= ALLOWED_MISSES
    setResult(correct)
    onAnswer({ correct, rtMs: elapsed(), hintUsed: peeked })
  }
  const tap = (index: number) => {
    if (result !== null || tapped.includes(index)) return
    const next = [...tapped, index]
    setTapped(next)
    if (exercise.targetIndexes.every((target) => next.includes(target))) finish(next)
    else if (exercise.cells[index].isTarget) feel('light', { step: found })
    else feel('wrong')
  }

  return (
    <>
      <div className="st-body is-centered is-ask">
        <p className="st-prompt is-strong">在招牌里{exercise.promptZh}</p>
        <div className="st-hunt-aid">
          <p className="st-found" role="status">已找到 <b>{found}</b>/{total}</p>
          {exercise.audioText && <SpeakButton text={exercise.audioText} />}
          {peeked || result !== null
            ? <p className="st-peek" role="status">就是它<Ja serif>{exercise.targetChar}</Ja></p>
            : <button type="button" className="st-text-btn" onClick={() => setPeeked(true)}>想不起来？偷看字形</button>}
        </div>
        <div className="st-hunt">
          {exercise.cells.map((cell) => {
            const isTapped = tapped.includes(cell.index)
            const state = cell.isTarget ? (isTapped ? 'is-hit' : result !== null ? 'is-missed' : '') : isTapped ? 'is-miss' : ''
            return (
              <button key={cell.index} type="button" lang="ja" className={`st-sign is-${cell.font} ${state}`} aria-pressed={isTapped}
                disabled={result !== null} onClick={() => tap(cell.index)}>
                <span>{cell.char}</span>
              </button>
            )
          })}
        </div>
      </div>
      {result === null ? (
        <Dock><DockButton tone="plain" onClick={() => finish(tapped)}>找不到更多了，看答案</DockButton></Dock>
      ) : (
        <ResultDock correct={result} title={result ? '全找到了，换了字体也认得' : undefined} onNext={onNext}>
          {result ? (peeked ? '这次偷看过，之后不看再找一次。' : undefined) : found === total ? '都找到了，不过点错了几个相似的字。' : '虚线框里的也是它，只是换了字体。'}
        </ResultDock>
      )}
    </>
  )
}
