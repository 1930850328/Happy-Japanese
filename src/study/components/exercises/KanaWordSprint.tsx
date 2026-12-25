import { useEffect, useRef, useState } from 'react'

import { isWordRomajiAccepted, type KanaWordSprintExercise } from '../../engine/index.ts'
import { useHotkeys } from '../../hooks/useHotkeys.ts'
import { feel } from '../../ui/feel.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { Reveal, ResultDock } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'

interface Attempt {
  text: string
  correct: boolean
  ms: number
}

export function KanaWordSprint({ exercise, onAnswer, onNext }: ExerciseProps<KanaWordSprintExercise>) {
  const { words, targetMsPerChar } = exercise
  const [at, setAt] = useState(0)
  const [attempts, setAttempts] = useState<readonly Attempt[]>([])
  const [draft, setDraft] = useState('')
  const shownAt = useRef(0)
  const finished = attempts.length === words.length
  const showing = attempts[at] as Attempt | undefined
  const word = words[at]
  const isExam = exercise.phase === 'exam'
  /** 考试里不揭晓读音和意思。 */
  const shown = isExam ? undefined : showing

  // 每个词单独计时，看答案的停顿不算进速度里。
  useEffect(() => {
    shownAt.current = performance.now()
  }, [at])
  useEffect(() => {
    if (!showing || finished) return
    const timer = window.setTimeout(() => { setAt(at + 1); setDraft('') }, showing.correct ? 420 : 1500)
    return () => window.clearTimeout(timer)
  }, [showing, finished, at])

  const submit = (text: string) => {
    if (showing || !text) return
    const attempt = { text, correct: isWordRomajiAccepted(text, word.romaji), ms: Math.round(performance.now() - shownAt.current) }
    const next = [...attempts, attempt]
    setAttempts(next)
    setDraft(text)
    if (next.length < words.length) {
      feel(attempt.correct ? 'right' : 'wrong', { step: next.length - 1 })
      return
    }
    onAnswer({
      correct: next.every((item) => item.correct),
      rtMs: next.reduce((sum, item) => sum + item.ms, 0),
      wrongItemIds: words.flatMap((item, index) => (next[index].correct ? [] : item.itemIds)),
    })
  }
  useHotkeys((key) => {
    if (showing) return false
    const option = word.options[Number(key) - 1]
    if (option) submit(option.text)
    else if (/^[a-zA-Z'-]$/.test(key)) setDraft((text) => (text + key.toLowerCase()).slice(0, 24))
    else if (key === 'Backspace') setDraft((text) => text.slice(0, -1))
    else if (key === 'Enter' && draft) submit(draft)
    else return false
    return true
  })

  const perChar = attempts.reduce((sum, item) => sum + item.ms, 0) / exercise.charCount / 1000
  const target = targetMsPerChar / 1000
  const wrong = attempts.filter((item) => !item.correct).length
  return (
    <>
      <div className={`st-body is-centered ${!finished || isExam ? 'is-ask' : ''}`}>
        {words.length > 1 && <div className="st-sprint-dots" role="img" aria-label={`第 ${at + 1} 个，共 ${words.length} 个`}>
          {words.map((item, index) => {
            const attempt = attempts[index] as Attempt | undefined
            return <span key={item.wordId} className={attempt ? (attempt.correct ? 'is-correct' : 'is-wrong') : index === at ? 'is-now' : ''} />
          })}
        </div>}
        {!finished || isExam ? (
          <>
            <p className="st-prompt">{words.length > 1 ? `连着读 ${words.length} 个词，看到就选` : exercise.promptZh}</p>
            <Ja serif as="div" className={`st-sprint-word ${word.surface.length > 5 ? 'is-long' : ''}`}>{word.surface}</Ja>
            <p className={`st-slot is-word ${shown ? (shown.correct ? 'is-correct' : 'is-wrong') : ''}`} role="status">
              {shown ? <>{word.romaji}<small>{word.meaningZh}</small></> : draft || <span aria-hidden />}
            </p>
            <div className="st-choices is-grid">
              {word.options.map((option) => (
                <button key={`${at}-${option.id}`} type="button" disabled={Boolean(showing)} onClick={() => submit(option.text)}
                  className={`st-choice is-romaji ${isExam && showing ? (option.text === showing.text ? 'is-chosen' : 'is-dim') : showing ? (option.id === word.answerId ? (showing.correct ? 'is-answer is-hit' : 'is-answer') : option.text === showing.text ? 'is-picked-wrong' : 'is-dim') : ''}`}>
                  {option.text}
                </button>
              ))}
            </div>
          </>
        ) : (
          <Reveal>
            <p className="st-speed"><b>{perChar.toFixed(2)}</b> 秒 / 字</p>
            <div className="st-speed-bar" role="img" aria-label={`目标 ${target} 秒每字`}>
              <span style={{ width: `${Math.min(100, (perChar / (target * 4)) * 100)}%` }} className={perChar <= target ? 'is-fast' : ''} />
              <i><small>目标 {target}</small></i>
            </div>
            <p className="st-fine">{perChar <= target ? '已经接近看中文的速度了。' : '先认准，速度会自己跟上来。'}</p>
            <ul className="st-sprint-list">
              {words.map((item, index) => (
                <li key={item.wordId} className={attempts[index].correct ? '' : 'is-wrong'}>
                  <Ja serif>{item.surface}</Ja><span>{item.romaji}</span><span>{item.meaningZh}</span><SpeakButton text={item.surface} />
                </li>
              ))}
            </ul>
          </Reveal>
        )}
      </div>
      {finished && !isExam && <ResultDock correct={wrong === 0} title={wrong === 0 ? `${words.length} 个全对` : `对了 ${words.length - wrong} 个，标出来的再看一眼`} onNext={onNext} />}
    </>
  )
}
