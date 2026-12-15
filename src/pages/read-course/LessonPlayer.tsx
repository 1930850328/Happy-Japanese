import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { PLAYABLE_LESSONS, SYLLABUS } from '../../data/read-course'
import type { LessonContent } from '../../data/read-course'
import { buildReview, buildWarmup } from './engine'
import s from './read.module.css'
import { StepCards } from './StepCards'
import { StepFlow } from './StepFlow'
import { StepStory } from './StepStory'
import { StepWrap } from './StepWrap'
import { completeLesson, getProgress, setResume, touchStudy } from './store'

type StepId = 'review' | 'cards' | 'story' | 'wrap'

const STEP_NAME: Record<StepId, string> = { review: '温故', cards: '新知', story: '短文', wrap: '小结' }

function scrollTop() {
  window.scrollTo({ top: 0 })
}

/** 一节课：固定 4 步（第 1 课没有温故）。 */
export function LessonPlayer({ lesson }: { lesson: LessonContent }) {
  const navigate = useNavigate()
  const n = lesson.n
  const steps: StepId[] = lesson.review ? ['review', 'cards', 'story', 'wrap'] : ['cards', 'story', 'wrap']
  const [stepIndex, setStepIndex] = useState(() => {
    const resume = getProgress().resume
    return resume && resume.lesson === n ? Math.min(resume.step, steps.length - 1) : 0
  })
  // 进入本课时就把温故定下来，学习途中不再变动。
  const [reviewUnits] = useState(() => buildReview(n, getProgress()))
  const step = steps[stepIndex]

  const go = (next: number) => {
    setStepIndex(next)
    setResume(n, next)
    scrollTop()
  }

  const finish = (target: string) => {
    completeLesson(n)
    navigate(target)
    scrollTop()
  }

  return (
    <div className={s.player} data-lesson={n}>
      <header className={s.playerTop}>
        <Link to="/read" className={s.iconBtn} aria-label="返回课程首页">
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
        <p className={s.playerTitle}>
          第 {n} 课 · {SYLLABUS[n - 1].title}
        </p>
        <ol className={s.stepper} aria-label="本课步骤">
          {steps.map((id, index) => (
            <li key={id} data-state={index < stepIndex ? 'done' : index === stepIndex ? 'now' : 'todo'} aria-current={index === stepIndex ? 'step' : undefined}>
              <i aria-hidden="true">{index + 1}</i>
              {STEP_NAME[id]}
            </li>
          ))}
        </ol>
      </header>

      <main className={s.playerMain}>
        {step === 'review' && lesson.review ? (
          <StepFlow eyebrow="温故 · 上一集" lead={lesson.review.lead} units={reviewUnits} cta="开始今日新知" onFinish={() => go(stepIndex + 1)} />
        ) : null}
        {step === 'cards' ? <StepCards lesson={lesson} onFinish={() => go(stepIndex + 1)} /> : null}
        {step === 'story' ? <StepStory lesson={lesson} onFinish={() => go(stepIndex + 1)} /> : null}
        {step === 'wrap' ? (
          <StepWrap lesson={lesson} onDone={() => finish('/read')} onContinue={() => finish(n < PLAYABLE_LESSONS ? `/read/${n + 1}` : '/read')} />
        ) : null}
      </main>
    </div>
  )
}

/** 隔了几天后的一键热身：不显示任何“待复习”数字，读完就算。 */
export function WarmupPlayer() {
  const navigate = useNavigate()
  const [units] = useState(() => buildWarmup(getProgress()))

  return (
    <div className={s.player} data-lesson="warmup">
      <header className={s.playerTop}>
        <Link to="/read" className={s.iconBtn} aria-label="返回课程首页">
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
        <p className={s.playerTitle}>3 分钟热身</p>
      </header>
      <main className={s.playerMain}>
        <StepFlow
          eyebrow="热身回顾"
          lead="隔了几天没关系。把上次那一集再读一遍，手感就回来了。"
          units={units}
          cta="热身完成，回到课程"
          onFinish={() => {
            touchStudy()
            navigate('/read')
            scrollTop()
          }}
        />
      </main>
    </div>
  )
}
