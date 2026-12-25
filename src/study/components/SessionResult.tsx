import { ArrowRight } from 'lucide-react'
import type { CSSProperties } from 'react'

import { contentRepo, EXAMS, type SessionOptions } from '../engine/index.ts'
import { useFinishCue } from '../hooks/useFinishCue.ts'
import { isTrial, type StudySession } from '../hooks/useStudySession.ts'
import { useDashboardStats, useStudyStore } from '../hooks/useStudyStore.ts'
import { describeItem, formatSeconds } from '../ui/labels.ts'
import { BASE_KANA_IDS } from '../ui/kanaChart.ts'
import { examUrl, findNextStep, isFirstVisit } from '../ui/route.ts'
import { sessionUrl } from '../ui/sessionParams.ts'
import { Ja, LevelTag, RestTip } from './common.tsx'
import { Link } from './Link.tsx'
import { LitSheet } from './LitSheet.tsx'

const SHOWN_ITEMS = 12

/** 假名题比的是反应快慢；没有假名题的课就给出每题平均用时。 */
function averagePace({ plan, log }: StudySession): { label: string; value: string } {
  const timed = log.flatMap((entry, index) => {
    const exercise = plan.exercises[index]
    if (!entry.scored || entry.rtMs === null) return []
    const ms = exercise.kind === 'kana_word_sprint' ? entry.rtMs / exercise.charCount : exercise.kind === 'kana_word_read' ? entry.rtMs / exercise.itemIds.length : entry.rtMs
    return [{ ms, quick: exercise.module === 'kana' && exercise.kind !== 'kana_font_hunt' }]
  })
  const quick = timed.filter((item) => item.quick)
  const used = quick.length > 0 ? quick : timed
  if (used.length === 0) return { label: '平均用时', value: '—' }
  return { label: quick.length > 0 ? '认假名平均' : '平均每题', value: formatSeconds(used.reduce((sum, item) => sum + item.ms, 0) / used.length) }
}

/** 主按钮永远是「继续下一课」；自己挑的内容，另给一个「再练一次」。 */
function sideAction(options: SessionOptions, search: string): { url: string; label: string } | null {
  switch (options.mode) {
    case 'recommended': case 'mixed_showcase': case 'baseline': case 'exam': return null
    case 'weakness_drill': return { url: examUrl(options.examId), label: '再考一次' }
    case 'reading_level': return options.passageId ? { url: '/study/reader', label: '再挑一篇' } : { url: `/study/session${search}`, label: '这一级再读几篇' }
    default: return { url: `/study/session${search}`, label: '这一组再练' }
  }
}

export function SessionResult({ session, options, search }: { session: StudySession; options: SessionOptions; search: string }) {
  const { plan, log, upgraded } = session
  const stats = useDashboardStats()
  const progress = useStudyStore((state) => state.progress)
  const newlyLit = upgraded.filter(({ id, from }) => from === 'unseen' && BASE_KANA_IDS.has(id)).map(({ id }) => id)
  useFinishCue(newlyLit.length)
  const kana = upgraded.flatMap(({ id, to }) => { const item = contentRepo.kanaById.get(id); return item ? [{ item, to }] : [] })
  const others = upgraded.filter(({ id }) => !contentRepo.kanaById.has(id))
  // 出关重考不重复算进答对率。
  const scored = log.filter((entry, index) => entry.scored && !plan.exercises[index].attempt)
  const correct = scored.filter((entry) => entry.correct).length
  const pace = averagePace(session)
  const touched = new Set(plan.exercises.flatMap((exercise) => exercise.itemIds))
  const parked = progress.priorityWarmupIds.filter((id) => touched.has(id))
  const trial = isTrial(options)
  const side = sideAction(options, search)
  const { exam, station, stationNo } = findNextStep(stats, progress)
  return (
    <>
      <div className="st-body is-centered st-result">
        {newlyLit.length > 0 && <LitSheet script={contentRepo.kanaById.get(newlyLit[0])?.script ?? 'hiragana'} />}
        <h1>{plan.isComeback ? '热身完成' : plan.step === 'consolidation' ? '巩固完了' : options.mode === 'weakness_drill' ? '补弱做完了' : trial ? '体验完了' : '这一课学完了'}</h1>
        <p className="st-result-title">{options.mode === 'weakness_drill' ? EXAMS[options.examId].titleZh : trial ? '只是看看题型，不算进学习进度' : plan.titleZh}</p>
        <dl className="st-stats">
          <div className="is-ring" style={{ '--done': `${scored.length > 0 ? (correct / scored.length) * 100 : 0}%` } as CSSProperties}><dt>一次答对</dt><dd>{scored.length > 0 ? <>{correct}<small> / {scored.length}</small></> : '—'}</dd></div>
          <div><dt>{pace.label}</dt><dd>{pace.value}</dd></div>
          <div><dt>隔天还认得</dt><dd>{stats.mastery.next_day + stats.mastery.solid}</dd></div>
        </dl>
        {upgraded.length > 0 && (
          <section>
            <h2 className="st-section-title">今天的收获</h2>
            {kana.length > 0 && (
              <ul className="st-harvest">
                {kana.map(({ item, to }, at) => (
                  <li key={item.id} style={{ '--n': at } as CSSProperties}>
                    <Ja serif className={`st-glyph is-lit is-glow-${to === 'solid' ? 3 : to === 'next_day' ? 2 : 1}`}>{item.char}</Ja><small>{describeItem(item.id).noteZh}</small>
                  </li>
                ))}
              </ul>
            )}
            <ul className="st-upgraded">
              {others.slice(0, SHOWN_ITEMS).map(({ id, to }) => {
                const item = describeItem(id)
                return <li key={id}>{item.ja && <Ja serif>{item.ja}</Ja>}<span>{item.noteZh}</span><LevelTag level={to} /></li>
              })}
            </ul>
            {others.length > SHOWN_ITEMS && <p className="st-fine">还有 {others.length - SHOWN_ITEMS} 项。</p>}
            {upgraded.some((item) => item.to === 'seen_today') && <p className="st-fine">{kana.length > 0 ? '明天再认得一次，会更亮。' : '明天再认得一次，才算「隔天还认得」。'}</p>}
          </section>
        )}
        {parked.length > 0 && <p className="st-parked">还不稳的：<Ja>{parked.map((id) => describeItem(id).ja || describeItem(id).noteZh).join('、')}</Ja>。下次复习最先练，不用专门去补。</p>}
        {exam && options.mode !== 'weakness_drill' && (
          <Link className="st-offer" to={exam.url}><span><b>第 {stationNo} 站「{station.titleZh}」的课都学完了</b>{exam.label}</span><ArrowRight size={20} aria-hidden /></Link>
        )}
        <RestTip text={stats.gentleRestTipZh} />
      </div>
      <div className="st-dock"><div className="st-dock-inner">
        <Link className="st-btn is-primary" to={sessionUrl('recommended')}>{trial && isFirstVisit(progress) ? '开始第 1 课' : '继续下一课'}</Link>
        <div className="st-btn-row">
          {side && <Link className="st-btn is-plain" to={side.url}>{side.label}</Link>}
          <Link className="st-btn is-plain" to="/study">回首页</Link>
        </div>
      </div></div>
    </>
  )
}
