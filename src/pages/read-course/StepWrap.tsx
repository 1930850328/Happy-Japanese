import { ArrowRight, Check } from 'lucide-react'
import { useState } from 'react'

import { PLAYABLE_LESSONS, SYLLABUS } from '../../data/read-course'
import type { LessonContent } from '../../data/read-course'
import { coverageThrough } from './engine'
import { JaLine } from './JaLine'
import s from './read.module.css'

type StepWrapProps = {
  lesson: LessonContent
  /** 完成本课并回首页。 */
  onDone: () => void
  /** 完成本课并直接进下一课。 */
  onContinue: () => void
}

/** 本课小结：今天拿下了什么、一句已经能看懂的下集预告、覆盖率涨了多少。 */
export function StepWrap({ lesson, onDone, onContinue }: StepWrapProps) {
  const [showTeaser, setShowTeaser] = useState(false)
  const syllabus = SYLLABUS[lesson.n - 1]
  const before = coverageThrough(lesson.n - 1)
  const after = coverageThrough(lesson.n)
  const hasNext = lesson.n < PLAYABLE_LESSONS

  return (
    <div className={s.step} data-step="wrap">
      <p className={s.eyebrow}>本课小结</p>
      <h2 className={s.storyTitle}>今天你拿下了这 {syllabus.items.length} 样</h2>

      <ul className={s.gains}>
        {syllabus.items.map((item) => (
          <li key={item.id}>
            <Check size={15} aria-hidden="true" />
            <b lang="ja">{item.label}</b>
            <span>{item.gloss}</span>
          </li>
        ))}
      </ul>

      <div className={s.coverage} data-testid="coverage-delta">
        <span>日常日推覆盖率</span>
        <b>
          {before}% <i aria-hidden="true">→</i> {after}%
        </b>
      </div>

      <div className={s.teaser} data-gloss-frame>
        <p className={s.teaserLead}>{lesson.wrap.teaserLead}</p>
        <p className={s.teaserJa}>
          <JaLine ja={lesson.wrap.teaser.ja} size="big" />
        </p>
        {showTeaser ? (
          <p className={s.zh}>{lesson.wrap.teaser.zh}</p>
        ) : (
          <button type="button" className={s.link} onClick={() => setShowTeaser(true)}>
            这句你已经能看懂了。对一下意思
          </button>
        )}
      </div>

      <div className={s.stepFoot}>
        <button type="button" className={s.primary} onClick={onDone} data-testid="finish-lesson">
          完成本课，明天继续
        </button>
        {hasNext ? (
          <button type="button" className={s.ghost} onClick={onContinue} data-testid="continue-next">
            还有精神，接着学第 {lesson.n + 1} 课
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        ) : null}
        <p className={s.footHint}>每天 1–2 课刚刚好，学多了反而记不牢。</p>
      </div>
    </div>
  )
}
