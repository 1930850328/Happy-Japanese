import { ArrowRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { contentRepo as repo, STATIONS } from '../../engine/index.ts'
import { planSession, useDashboardStats, useStudyStore } from '../../hooks/useStudyStore.ts'
import { canCompareBaseline, examUrl, findNextStep } from '../../ui/route.ts'
import { sessionUrl } from '../../ui/sessionParams.ts'
import { BaselineOffer, Ja, MasteryCounts, RestTip } from '../common.tsx'
import { StationRoad } from './StationRoad.tsx'

export function Returning() {
  const stats = useDashboardStats()
  const progress = useStudyStore((state) => state.progress)
  const [now] = useState(() => Date.now())
  const plan = useMemo(() => planSession({ mode: 'recommended', now }, progress), [now, progress])
  const next = findNextStep(stats, progress)
  const { station, stationNo, lesson, exam } = next
  const due = stats.stations.filter((item) => item.recheck === 'due')
  /** 课名里带的假名单独放大，一眼看到今天学什么。 */
  const glyphs = !exam && !plan.isComeback && lesson?.module === 'kana' ? lesson.itemIds.map((id) => repo.kanaById.get(id)?.char).join(' ') : ''
  const title = exam ? '这一站的课都学完了' : plan.isComeback ? plan.titleZh : lesson ? lesson.titleZh.split('：').at(-1) : '4 站都考过了'
  return (
    <>
      <h1 className="st-brand">日语只读课</h1>
      <section className="st-today" aria-label="今天这一课">
        <p className="st-today-where">
          <span>第 {stationNo} 站 · {station.titleZh}</span><span>已学 {station.lessonsDone} / {station.lessonsTotal} 课</span>
        </p>
        <span className="st-today-line" aria-hidden><i style={{ width: `${(station.lessonsDone / station.lessonsTotal) * 100}%` }} /></span>
        {glyphs && <Ja serif as="p" className="st-today-kana">{glyphs}</Ja>}
        <h2>{title}</h2>
        {exam ? (
          <>
            <Link className="st-btn is-primary" to={exam.url}>{exam.label} <ArrowRight size={20} aria-hidden /></Link>
            <Link className="st-btn is-plain" to={sessionUrl('recommended')}>先不考，继续今天这一课</Link>
          </>
        ) : plan.exercises.length === 0 ? (
          // 一路考试跳过来的人没有学习记录，出不了复习课，直接去读。
          <Link className="st-btn is-primary" to="/study/reader">去读真文 <ArrowRight size={20} aria-hidden /></Link>
        ) : (
          <Link className="st-btn is-primary" to={sessionUrl('recommended')}>继续今天这一课 <ArrowRight size={20} aria-hidden /></Link>
        )}
        <RestTip text={stats.gentleRestTipZh} />
      </section>
      <MasteryCounts counts={stats.mastery} explain />
      {due.map((item) => (
        <Link key={item.id} className="st-offer" to={examUrl(item.examId)}>
          <span><b>两周到了，看看还认得多少</b>复查：{STATIONS.find((entry) => entry.id === item.id)?.examTitleZh}</span><ArrowRight size={20} aria-hidden />
        </Link>
      ))}
      {canCompareBaseline(progress) && <BaselineOffer />}
      <StationRoad title="4 站路线" />
    </>
  )
}
