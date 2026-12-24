import { ArrowRight, Award, Check, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { EXAMS, STATIONS, type StationStats } from '../../engine/index.ts'
import { useDashboardStats, useStudyStore } from '../../hooks/useStudyStore.ts'
import { STATION_GOAL } from '../../ui/labels.ts'
import { drillUrl, examUrl, findNextStep, type NextStep } from '../../ui/route.ts'
import { sessionUrl } from '../../ui/sessionParams.ts'
import { StationPicker } from './StationPicker.tsx'

/** 4 站纵向主线。只展开正在学的那一站；其余收起，但随时能点开，没有锁。 */
export function StationRoad({ title, collapsed = false }: { title: string; collapsed?: boolean }) {
  const stats = useDashboardStats()
  const progress = useStudyStore((state) => state.progress)
  const next = findNextStep(stats, progress)
  // 展开的站放在地址里，做完题返回时还在原处。
  const [query, setQuery] = useSearchParams()
  const open = query.get('station') ?? (collapsed ? '' : next.station.id)
  return (
    <section>
      <h2 className="st-section-title">{title}</h2>
      <ol className="st-road">
        {stats.stations.map((station, index) => (
          <StationCard key={station.id} no={index + 1} station={station} next={next} isOpen={open === station.id} isNewcomer={collapsed}
            onToggle={() => setQuery({ station: open === station.id ? 'none' : station.id }, { replace: true, preventScrollReset: true })} />
        ))}
      </ol>
    </section>
  )
}

function statusOf(station: StationStats, isNext: boolean, isNewcomer: boolean): string {
  if (station.exam?.passed) return '已考过'
  if (station.status === 'cleared') return '已跳过'
  if (isNext) return isNewcomer ? '从这里开始' : '正在学'
  return station.lessonsDone > 0 ? '进行中' : `${station.lessonsTotal} 课`
}

function StationCard({ no, station, next, isOpen, isNewcomer, onToggle }: { no: number; station: StationStats; next: NextStep; isOpen: boolean; isNewcomer: boolean; onToggle: () => void }) {
  const isNext = next.station.id === station.id
  const isCleared = station.status === 'cleared'
  // 正在学的站先收着目录，只露下一步；特意点开别的站，就是来挑课的。
  const [picking, setPicking] = useState(!isNext)
  return (
    <li className={`st-station ${isCleared ? 'is-cleared' : isNext ? 'is-now' : ''} ${isOpen ? 'is-open' : ''}`}>
      <span className="st-station-no" aria-hidden>{isCleared ? <Check size={16} strokeWidth={3} /> : no}</span>
      <h3>
        <button type="button" className="st-station-head" aria-expanded={isOpen} onClick={onToggle}>
          <span><b>{station.titleZh}</b><em>{statusOf(station, isNext, isNewcomer)}</em></span>
          <span className="st-station-goal">{STATION_GOAL[station.id]}</span>
          <ChevronDown size={20} aria-hidden />
        </button>
      </h3>
      {isOpen && (
        <div className="st-station-body">
          {isNext && !next.exam && next.lesson && (
            <Link className="st-next" to={sessionUrl('recommended')}>
              <em>下一步</em><span>第 {next.lessonNo} 课 · {next.lesson.titleZh}</span><ArrowRight size={18} aria-hidden />
            </Link>
          )}
          {isNext && next.exam && (
            <Link className="st-next" to={next.exam.url}><em>下一步</em><span>{next.exam.label}</span><ArrowRight size={18} aria-hidden /></Link>
          )}
          <button type="button" className="st-pick-toggle" aria-expanded={picking} onClick={() => setPicking(!picking)}>
            <span>自己挑着学</span><small>已学完 {station.lessonsDone} / {station.lessonsTotal} 课</small><ChevronDown size={18} aria-hidden />
          </button>
          {picking && <StationPicker stationId={station.id} nextGroupId={next.lesson?.groupId} />}
        </div>
      )}
      <ExamEntry station={station} />
    </li>
  )
}

function ExamEntry({ station }: { station: StationStats }) {
  const { exam, examId, lessonsDone, lessonsTotal, status, recheck } = station
  const name = STATIONS.find((item) => item.id === station.id)?.examTitleZh
  const pass = Math.round(EXAMS[examId].passRatio * 100)
  const link = (label: string) => <Link to={examUrl(examId)}>{label}</Link>
  if (exam?.passed)
    return (
      <p className="st-station-exam">
        <span>最高 {exam.bestScore} 分{exam.reflexBadge && <strong className="st-reflex"><Award size={15} aria-hidden />条件反射</strong>}</span>
        {link(recheck === 'due' ? '两周到了，复查' : '再考一次')}
      </p>
    )
  if (exam)
    return (
      <p className="st-station-exam">
        <span>上次 {exam.lastScore} 分，{pass} 分算过</span>
        {(exam.drilledAt ?? 0) < exam.lastAttemptAt && <Link to={drillUrl(examId)}>3 分钟补弱</Link>}{link('再考一次')}
      </p>
    )
  return (
    <p className="st-station-exam">
      {status === 'cleared' ? link(`想补个成绩？${name}`) : lessonsDone === lessonsTotal ? link(`参加${name}`) : link('已有基础？考过跳过')}
    </p>
  )
}
