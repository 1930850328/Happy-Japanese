import { use, useState } from 'react'

import { contentRepo as repo, FIRST_LESSON_WORDS, type SessionPlan } from '../engine/index.ts'
import { feel } from '../ui/feel.ts'
import { LiftContext } from '../ui/lift.ts'
import { Ja, SpeakButton } from './common.tsx'
import { Dock, DockButton } from './exercises/Dock.tsx'

/** 父は酒を飲まない。 三个汉字全认识，意思却刚好相反。 */
const TRIAL_SENTENCE_ID = 'sk_021_2'

/** 第 1 课开头：先掉一次坑，再说清楚这一课学哪几个字、学完能读什么。 */
export function FirstLessonIntro({ plan, onStart }: { plan: SessionPlan; onStart: () => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  const lift = use(LiftContext)
  const sentence = repo.sentenceById.get(TRIAL_SENTENCE_ID)
  if (!sentence) return null
  const { ja, zh, contrast_ja: contrastJa, contrast_zh: contrastZh, evidence_span: key } = sentence
  const at = ja.indexOf(key)
  const done = picked !== null
  const chars = [...new Set(plan.exercises.filter((exercise) => exercise.phase === 'learn').map((exercise) => exercise.itemIds[0]))].map((id) => repo.kanaById.get(id)?.char)
  return (
    <>
      <div className="st-body is-centered">
        <section className={`st-trial ${done ? 'is-done' : ''}`} aria-label="先猜一句">
          <Ja serif as="p" className="st-trial-ja">{ja.slice(0, at)}{done ? <mark>{key}</mark> : key}{ja.slice(at + key.length)}</Ja>
          {!done ? (
            <>
              <p className="st-prompt">这句是什么意思？没学过也猜一下</p>
              <div className="st-trial-options">
                {[contrastZh, zh].map((option) => <button key={option} type="button" onClick={() => { lift?.capture(); setPicked(option); feel(option === zh ? 'right' : 'select') }}>{option}</button>)}
              </div>
            </>
          ) : (
            <div className="st-trial-answer" role="status">
              <h1>{picked === zh ? '猜对了：' : '其实是：'}{zh}</h1>
              <p>只看汉字，会以为爸爸喝酒。说「不」的是句尾这 2 个假名：<Ja serif className="st-key">{key}</Ja>。</p>
              <dl>
                <div><dt><Ja serif>{contrastJa}</Ja></dt><dd>{contrastZh}</dd></div>
                <div><dt><Ja serif>{ja}</Ja></dt><dd><b>{zh}</b></dd></div>
              </dl>
              <p className="st-trial-foot"><span>汉字你认识，这门课教剩下的字。</span><SpeakButton text={ja} /></p>
            </div>
          )}
        </section>
        {done && (
          <section className="st-promise">
            <Ja serif as="p">{chars.join(' ')}</Ja>
            <h2>先学这 {chars.length} 个，今天就能读懂 <Ja serif>{FIRST_LESSON_WORDS.join('、')}</Ja></h2>
          </section>
        )}
      </div>
      {done && <Dock><DockButton enter onClick={onStart}>开始学这 {chars.length} 个</DockButton></Dock>}
    </>
  )
}
