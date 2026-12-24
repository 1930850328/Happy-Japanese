import type { KanaIntroExercise } from '../../engine/index.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { Dock, DockButton } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'

export function KanaIntro({ exercise, onAnswer, onNext }: ExerciseProps<KanaIntroExercise>) {
  const elapsed = useReactionTimer()
  const pairName = exercise.script === 'hiragana' ? '片假名写法' : '平假名写法'
  return (
    <>
      <div className="st-body">
        <p className="st-prompt">{exercise.promptZh}</p>
        <article className="st-paper st-intro">
          <div className="st-intro-night">
          <div className="st-intro-top">
            {exercise.showPairChar ? <span className="st-pair">{pairName}<Ja serif>{exercise.pairChar}</Ja></span> : <span />}
            <SpeakButton text={exercise.sampleWords.length > 0 && /[っッー]/.test(exercise.char) ? exercise.sampleWords[0].surface : exercise.char} />
          </div>
          <Ja serif as="div" className={`st-intro-char st-window is-lit ${exercise.char.length > 1 ? 'is-wide' : ''}`}>{exercise.char}</Ja>
          </div>
          <p className="st-intro-romaji">{exercise.romajiLabel}</p>
          {exercise.originKanji && (
            <p className="st-origin">
              <span><Ja serif>{exercise.originKanji}</Ja><small>来自汉字</small></span>
              <i aria-hidden>→</i>
              <span className="is-now"><Ja serif>{exercise.char}</Ja><small>现在的样子</small></span>
            </p>
          )}
          <p className="st-mnemonic">{exercise.mnemonicZh}</p>
          {exercise.note && <p className="st-fine">{exercise.note}</p>}
        </article>
        {exercise.sampleWords.length > 0 && <section className="st-samples">
          <h3>已经能拼出这些词</h3>
          <ul>
            {exercise.sampleWords.map((word) => (
              <li key={word.surface}>
                <Ja serif className="st-sample-word">
                  {word.surface.split(exercise.char).flatMap((part, index) => (index === 0 ? [part] : [<mark key={index}>{exercise.char}</mark>, part]))}
                </Ja>
                <span>{word.meaningZh}{word.romaji && <small>{word.romaji}</small>}</span>
              </li>
            ))}
          </ul>
        </section>}
      </div>
      <Dock>
        <DockButton enter onClick={() => { onAnswer({ correct: true, rtMs: elapsed() }); onNext() }}>记住了，继续</DockButton>
      </Dock>
    </>
  )
}
