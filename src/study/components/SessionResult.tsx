import { Link } from 'react-router-dom'

import type { StudySession } from '../hooks/useStudySession.ts'
import { useDashboardStats } from '../hooks/useStudyStore.ts'
import { describeItem, formatSeconds } from '../ui/labels.ts'
import { Ja, LevelTag } from './common.tsx'

const SHOWN_ITEMS = 12

/** 假名题比的是反应快慢；没有假名题的课就给出每题平均用时。 */
function averagePace({ plan, log }: StudySession): { label: string; value: string } {
  const timed = log.flatMap((entry, index) => {
    const exercise = plan.exercises[index]
    if (!entry.scored || entry.rtMs === null) return []
    const ms = exercise.kind === 'kana_word_sprint' ? entry.rtMs / exercise.charCount : entry.rtMs
    return [{ ms, quick: exercise.module === 'kana' && exercise.kind !== 'kana_font_hunt' }]
  })
  const quick = timed.filter((item) => item.quick)
  const used = quick.length > 0 ? quick : timed
  if (used.length === 0) return { label: '平均用时', value: '—' }
  return { label: quick.length > 0 ? '认假名平均反应' : '平均每题用时', value: formatSeconds(used.reduce((sum, item) => sum + item.ms, 0) / used.length) }
}

export function SessionResult({ session, nextUrl, nextLabel }: { session: StudySession; nextUrl: string; nextLabel: string }) {
  const { coveragePercent } = useDashboardStats()
  const scored = session.log.filter((entry) => entry.scored)
  const correct = scored.filter((entry) => entry.correct).length
  const pace = averagePace(session)
  const gain = Math.round((coveragePercent - session.startCoverage) * 10) / 10
  const { upgraded } = session
  return (
    <>
      <div className="st-body st-result">
        <h1>这一节完成了</h1>
        <p className="st-result-title">{session.plan.titleZh}</p>
        <dl className="st-stats">
          <div><dt>答对</dt><dd>{scored.length > 0 ? <>{Math.round((correct / scored.length) * 100)}<small>%</small></> : '—'}</dd><dd className="is-note">{correct} / {scored.length} 题</dd></div>
          <div><dt>{pace.label}</dt><dd>{pace.value}</dd></div>
          <div><dt>大约看得懂</dt><dd>{coveragePercent.toFixed(1)}<small>%</small></dd><dd className="is-note">{gain > 0 ? `比开始前 +${gain}` : gain < 0 ? `比开始前 ${gain}` : '和开始前一样'}</dd></div>
        </dl>
        {upgraded.length > 0 && (
          <section>
            <h2 className="st-section-title">这一节的进展</h2>
            <ul className="st-upgraded">
              {upgraded.slice(0, SHOWN_ITEMS).map(({ id, to }) => {
                const item = describeItem(id)
                return <li key={id}>{item.ja && <Ja serif>{item.ja}</Ja>}<span>{item.noteZh}</span><LevelTag level={to} /></li>
              })}
            </ul>
            {upgraded.length > SHOWN_ITEMS && <p className="st-fine">还有 {upgraded.length - SHOWN_ITEMS} 项。</p>}
          </section>
        )}
        {correct < scored.length && <p className="st-fine">没答对的已经记下，之后会自然再遇到，不用专门去补。</p>}
      </div>
      <div className="st-dock"><div className="st-dock-inner">
        <Link className="st-btn is-primary" to={nextUrl}>{nextLabel}</Link>
        <Link className="st-btn is-plain" to="/study">回到地图</Link>
      </div></div>
    </>
  )
}
