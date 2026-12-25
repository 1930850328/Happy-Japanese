import { useState } from 'react'

import { contentRepo, isKanaRomajiAccepted, type KanaRomajiInputExercise } from '../../engine/index.ts'
import { useHotkeys } from '../../hooks/useHotkeys.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { formatSeconds } from '../../ui/labels.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { ResultDock } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'

export function KanaRomajiInput({ exercise, onAnswer, onNext }: ExerciseProps<KanaRomajiInputExercise>) {
  const [draft, setDraft] = useState('')
  const [submitted, setSubmitted] = useState<{ text: string; correct: boolean; ms: number } | null>(null)
  const elapsed = useReactionTimer()

  const submit = (text: string) => {
    if (submitted || !text) return
    const ms = elapsed()
    const correct = isKanaRomajiAccepted(text, exercise.acceptedRomaji)
    setDraft(text)
    setSubmitted({ text, correct, ms })
    onAnswer({ correct, rtMs: ms })
  }
  // 不放真正的输入框：手机上不会弹出系统键盘，桌面上直接敲就行。
  useHotkeys((key) => {
    if (submitted) return false
    if (/^[a-zA-Z]$/.test(key)) setDraft((text) => (text + key.toLowerCase()).slice(0, 5))
    else if (key === 'Backspace') setDraft((text) => text.slice(0, -1))
    else if (key === 'Enter' && draft) submit(draft)
    else return false
    return true
  })

  const others = exercise.acceptedRomaji.filter((item) => item !== exercise.romaji)
  return (
    <>
      <div className="st-body is-centered is-ask">
        <p className="st-prompt">点一块读音，或者直接打字</p>
        <div className="st-big-kana">
          <Ja serif>{exercise.char}</Ja>
          {submitted && <SpeakButton text={exercise.char} />}
        </div>
        <p className={`st-slot ${submitted ? (submitted.correct ? 'is-correct' : 'is-wrong') : ''}`} role="status" aria-label={draft ? `已输入 ${draft}` : '还没输入'}>
          {draft || <span aria-hidden />}
          {submitted && !submitted.correct && <b>{exercise.romaji}</b>}
        </p>
        <div className="st-keypad">
          {exercise.tiles.map((tile) => (
            <button key={tile} type="button" disabled={submitted !== null}
              className={submitted ? (tile === exercise.romaji ? (submitted.correct ? 'is-answer is-hit' : 'is-answer') : tile === submitted.text ? 'is-picked-wrong' : 'is-dim') : ''}
              onClick={() => submit(tile)}>
              {tile}
            </button>
          ))}
        </div>
      </div>
      {submitted && (
        <ResultDock correct={submitted.correct} onNext={onNext}
          title={submitted.correct ? `对了，${formatSeconds(submitted.ms)}${submitted.ms <= exercise.targetRtMs ? '，很快' : ''}` : undefined}>
          {!submitted.correct ? contentRepo.kanaByChar.get(exercise.char)?.mnemonic_zh : others.length > 0 ? `打 ${others.join('、')} 也算对。` : undefined}
        </ResultDock>
      )}
    </>
  )
}
