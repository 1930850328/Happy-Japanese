import type { SkeletonContrastExercise } from '../../engine/index.ts'
import { useReactionTimer } from '../../hooks/useReactionTimer.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { Dock, DockButton } from './Dock.tsx'
import type { ExerciseProps } from './types.ts'

const TONES = ['is-vermilion', 'is-indigo'] as const

/** 例句里原样出现了某种说法，就用那种说法的颜色点亮它。 */
function Marked({ ja, forms }: { ja: string; forms: SkeletonContrastExercise['forms'] }) {
  const which = forms.findIndex((form) => ja.includes(form.full))
  if (which < 0) return ja
  const { full } = forms[which]
  const start = ja.indexOf(full)
  return <>{ja.slice(0, start)}<mark className={TONES[which]}>{full}</mark>{ja.slice(start + full.length)}</>
}

export function SkeletonContrast({ exercise, onAnswer, onNext }: ExerciseProps<SkeletonContrastExercise>) {
  const elapsed = useReactionTimer()
  // 「A＝甲；B＝乙」正好两段时，分别挂到两种说法下面。
  const notes = exercise.explainZh.split('；')
  const paired = notes.length === 2
  const sentences = [exercise.sentence, exercise.contrastSentence]
  return (
    <>
      <div className="st-body">
        <p className="st-prompt">{exercise.promptZh}</p>
        <article className="st-paper st-contrast">
          <Ja as="p" className="st-pattern">{exercise.pattern}</Ja>
          <div className="st-forms">
            {exercise.forms.map((form, index) => (
              <Ja serif as="div" key={form.full} className="st-form">
                <span className="st-stem">{exercise.sharedStem}</span>
                <span className={`st-tail ${TONES[index]}`}>{form.tail || <i aria-label="没有词尾">∅</i>}</span>
              </Ja>
            ))}
          </div>
          {paired ? (
            <ul className="st-notes">{notes.map((note, index) => <li key={note} className={TONES[index]}>{note}</li>)}</ul>
          ) : (
            <p className="st-notes-single">{exercise.explainZh}</p>
          )}
        </article>
        <p className="st-plain">{exercise.plainZh}</p>
        <section className="st-samples">
          <h3>放进句子里看</h3>
          <ul className="st-pair-sentences">
            {sentences.map((sentence) => (
              <li key={sentence.ja}>
                <div>
                  <Ja serif as="p"><Marked ja={sentence.ja} forms={exercise.forms} /></Ja>
                  <p>{sentence.zh}</p>
                </div>
                <SpeakButton text={sentence.ja} />
              </li>
            ))}
          </ul>
        </section>
        {exercise.kanjiTrapNoteZh && (
          <section className="st-reveal is-amber"><h3>汉字会骗你的地方</h3><p>{exercise.kanjiTrapNoteZh}</p></section>
        )}
      </div>
      <Dock>
        <DockButton enter onClick={() => { onAnswer({ correct: true, rtMs: elapsed() }); onNext() }}>看清了，继续</DockButton>
      </Dock>
    </>
  )
}
