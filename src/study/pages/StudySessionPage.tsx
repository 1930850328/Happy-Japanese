import { Flame, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { BaselineResult, ExamResult } from '../components/ExamResult.tsx'
import { BaselineIntro, ExamIntro } from '../components/ExamIntro.tsx'
import { FirstLessonIntro } from '../components/FirstLessonIntro.tsx'
import { ExerciseView } from '../components/exercises/ExerciseView.tsx'
import { KanaBonus } from '../components/exercises/KanaBonus.tsx'
import { SessionResult } from '../components/SessionResult.tsx'
import { StudyShell } from '../components/StudyShell.tsx'
import type { SessionOptions } from '../engine/index.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { comboOf, useStudySession } from '../hooks/useStudySession.ts'
import { useStudyStore } from '../hooks/useStudyStore.ts'
import { phaseLabel, phaseNote, phaseSegments } from '../ui/phase.ts'
import { isFirstVisit } from '../ui/route.ts'
import { parseSessionParams } from '../ui/sessionParams.ts'

export function StudySessionPage() {
  const { key, search } = useLocation()
  const sessionKey = `${key}${search}`
  return <StudyShell nav={false}><SessionGate key={sessionKey} sessionKey={sessionKey} search={search} /></StudyShell>
}

function SessionGate({ sessionKey, search }: { sessionKey: string; search: string }) {
  const [options] = useState(() => parseSessionParams(new URLSearchParams(search), Date.now()))
  // 学过之后才来「留底」，记下的就不是学之前的水平了。
  const [tooLate] = useState(() => {
    const { baselineAnswers, completedSessions } = useStudyStore.getState().progress
    return options?.mode === 'baseline' && baselineAnswers.before.length === 0 && completedSessions > 0
  })
  if (!options) return <Fallback title="没找到这节练习" note="地址可能不完整，回首页重新选一组吧。" />
  if (tooLate) return <Fallback title="这个对比要在学之前做" note="你已经开始学了，直接往下学就好。" />
  return <SessionRunner sessionKey={sessionKey} options={options} search={search} />
}

function Fallback({ title, note }: { title: string; note: string }) {
  usePageTitle(title)
  return (
    <main className="st-session">
      <div className="st-body is-centered st-fallback"><h1>{title}</h1><p>{note}</p></div>
      <div className="st-dock"><div className="st-dock-inner"><Link className="st-btn is-primary" to="/study">回首页</Link></div></div>
    </main>
  )
}

function SessionRunner({ sessionKey, options, search }: { sessionKey: string; options: SessionOptions; search: string }) {
  const session = useStudySession(sessionKey, options)
  const [started, setStarted] = useState(false)
  const isRepeatBaseline = useStudyStore((state) => state.progress.baselineAnswers.before.length > 0)
  // 人生第一课：开头先猜一句，再说今天能学到什么。
  const [isFirstLesson] = useState(() => session.plan.step === 'lesson' && session.log.length === 0 && isFirstVisit(useStudyStore.getState().progress))
  usePageTitle(session.plan.titleZh)
  const { plan, index, stage, exercise, outcome } = session
  const total = plan.exercises.length
  if (total === 0) return <Fallback title="这里暂时没有能练的内容" note="先学前面几组假名，内容就会出现。" />

  const finished = session.log.length
  const isTest = options.mode === 'exam' || options.mode === 'baseline'
  const waiting = (isTest || isFirstLesson) && finished === 0 && !started
  const note = exercise ? phaseNote(plan, index) : ''
  const start = () => setStarted(true)
  const combo = !isTest && exercise && finished > index && !exercise.isExposure ? comboOf(session.log) : 0
  return (
    <main className={`st-session ${isTest ? 'is-exam' : ''}`}>
      <header className="st-bar">
        <Link to="/study" className="st-icon-btn" aria-label={isTest ? '退出，这次不算' : '退出这一课，答过的都已保存'}><X size={22} aria-hidden /></Link>
        <div className="st-bar-track" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={finished} aria-label="进度">
          {phaseSegments(plan, finished).map((segment, at) => (
            <span key={at} style={{ flexGrow: segment.size }}><i style={{ width: `${(segment.done / segment.size) * 100}%` }} /></span>
          ))}
        </div>
        <span className="st-bar-kind">{waiting && isFirstLesson ? '先猜一句' : exercise ? phaseLabel(plan, exercise) : stage === 'egg' ? '小彩蛋' : '小结'}</span>
        <span className="st-bar-count">{Math.min(index + 1, total)}/{total}</span>
      </header>
      {combo >= 3 && <p key={combo} className="st-combo"><Flame size={18} aria-hidden />连对 {combo}</p>}
      {waiting ? (
        <div className="st-stage">
          {isFirstLesson ? <FirstLessonIntro plan={plan} onStart={start} /> : options.mode === 'exam' ? <ExamIntro examId={options.examId} plan={plan} onStart={start} /> : <BaselineIntro again={isRepeatBaseline} onStart={start} />}
        </div>
      ) : exercise && (
        <div key={exercise.id} className="st-stage">
          {note && <p className="st-phase-note">{note}</p>}
          <ExerciseView exercise={exercise} onAnswer={session.answer} onNext={session.next} />
        </div>
      )}
      {stage === 'egg' && plan.easterEgg && <div className="st-stage"><KanaBonus egg={plan.easterEgg} onNext={session.next} /></div>}
      {stage === 'result' && (
        <div className="st-stage">
          {outcome?.kind === 'exam' ? <ExamResult outcome={outcome} />
            : outcome?.kind === 'baseline' ? <BaselineResult stage={outcome.stage} session={session} />
            : <SessionResult session={session} options={options} search={search} />}
        </div>
      )}
    </main>
  )
}
