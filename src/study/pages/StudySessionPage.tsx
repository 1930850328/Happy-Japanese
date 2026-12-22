import { X } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { ExerciseView } from '../components/exercises/ExerciseView.tsx'
import { KanaBonus } from '../components/exercises/KanaBonus.tsx'
import { SessionResult } from '../components/SessionResult.tsx'
import { StudyShell } from '../components/StudyShell.tsx'
import type { SessionOptions } from '../engine/index.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { useStudySession } from '../hooks/useStudySession.ts'
import { parseSessionParams, sessionUrl } from '../ui/sessionParams.ts'

export function StudySessionPage() {
  const { key, search } = useLocation()
  const sessionKey = `${key}${search}`
  return <StudyShell nav={false}><SessionGate key={sessionKey} sessionKey={sessionKey} search={search} /></StudyShell>
}

function SessionGate({ sessionKey, search }: { sessionKey: string; search: string }) {
  const [options] = useState(() => parseSessionParams(new URLSearchParams(search), Date.now()))
  return options ? <SessionRunner sessionKey={sessionKey} options={options} search={search} /> : <Fallback title="没找到这节练习" note="地址可能不完整，回到地图重新选一组吧。" />
}

function Fallback({ title, note }: { title: string; note: string }) {
  usePageTitle(title)
  return (
    <main className="st-session">
      <div className="st-body is-centered st-fallback"><h1>{title}</h1><p>{note}</p></div>
      <div className="st-dock"><div className="st-dock-inner"><Link className="st-btn is-primary" to="/study">回到地图</Link></div></div>
    </main>
  )
}

/** 体验完接正课；看完单篇接着读同一级；其余继续当前范围，引擎会自动往后推进。 */
function nextStep(options: SessionOptions, search: string): { url: string; label: string } {
  if (options.mode === 'mixed_showcase') return { url: sessionUrl('recommended'), label: '开始今天这一节' }
  if (options.mode === 'reading_level' && options.passageId) return { url: '/study/reader', label: '再挑一篇读' }
  return { url: `/study/session${search}`, label: '继续下一节' }
}

function SessionRunner({ sessionKey, options, search }: { sessionKey: string; options: SessionOptions; search: string }) {
  const session = useStudySession(sessionKey, options)
  usePageTitle(session.plan.titleZh)
  const { plan, index, stage, exercise } = session
  const total = plan.exercises.length
  if (total === 0) return <Fallback title="这里暂时没有能练的内容" note="先学前面几组假名，内容就会出现。" />

  const next = nextStep(options, search)
  const finished = session.log.length
  return (
    <main className="st-session">
      <header className="st-bar">
        <Link to="/study" className="st-icon-btn" aria-label="退出这一节，进度已保存"><X size={22} aria-hidden /></Link>
        <div className="st-bar-track" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={finished} aria-label="本节进度">
          <span style={{ width: `${(finished / total) * 100}%` }} />
        </div>
        <span className="st-bar-kind">{exercise?.labelZh ?? (stage === 'egg' ? '小彩蛋' : '小结')}</span>
        <span className="st-bar-count">{Math.min(index + 1, total)}/{total}</span>
      </header>
      {exercise && <div key={exercise.id} className="st-stage"><ExerciseView exercise={exercise} onAnswer={session.answer} onNext={session.next} /></div>}
      {stage === 'egg' && plan.easterEgg && <div className="st-stage"><KanaBonus egg={plan.easterEgg} onNext={session.next} /></div>}
      {stage === 'result' && <div className="st-stage"><SessionResult session={session} nextUrl={next.url} nextLabel={next.label} /></div>}
    </main>
  )
}
