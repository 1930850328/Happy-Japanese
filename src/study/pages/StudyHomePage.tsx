import { ArrowRight, ChevronRight, Settings } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'

import type { KanaScript } from '../../generated/content/types.ts'
import { BaselineOffer, Ja, RestTip } from '../components/common.tsx'
import { KanaSheet } from '../components/KanaSheet.tsx'
import { Link } from '../components/Link.tsx'
import { StudyShell } from '../components/StudyShell.tsx'
import { contentRepo as repo, curriculumOf, STATIONS, type DashboardStats, type SessionPlan, type StationStats } from '../engine/index.ts'
import { useIgnition } from '../hooks/useIgnition.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { planSession, useDashboardStats, useStudyStore } from '../hooks/useStudyStore.ts'
import { BASE_KANA_IDS, litCount, litIds } from '../ui/kanaChart.ts'
import { canCompareBaseline, examUrl, findNextStep, isFirstVisit, type NextStep } from '../ui/route.ts'
import { sessionUrl } from '../ui/sessionParams.ts'

export function StudyHomePage() {
  usePageTitle('学习')
  return <StudyShell><Home /></StudyShell>
}

/** 每题按 8 秒粗估，只用来说「约几分钟」。 */
const minutesOf = (plan: SessionPlan) => Math.max(1, Math.round((plan.exercises.length * 8) / 60))

const NEW_ITEM: Record<string, string> = { kana: '个新字', skeleton: '个句子骨架', vocab: '个词', reading: '篇短文' }

/** 这一节在做什么。画面上只留分钟数，这一句给读屏软件。 */
function spokenPlan(plan: SessionPlan, { lesson }: NextStep): string {
  if (plan.step !== 'lesson' || !lesson) return '复习加读句子，不学新的'
  const hasReview = plan.exercises.some((exercise) => exercise.phase === 'warmup')
  return `${hasReview ? '先复习，再学' : '学'} ${lesson.itemIds.length} ${NEW_ITEM[lesson.module]}`
}

/** 首页只回答一件事：今天点亮哪几个字。其余都收进五十音图、「全部课程」和「设置」。 */
function Home() {
  const stats = useDashboardStats()
  const progress = useStudyStore((state) => state.progress)
  const [now] = useState(() => Date.now())
  const plan = useMemo(() => planSession({ mode: 'recommended', now }, progress), [now, progress])
  const next = findNextStep(stats, progress)
  const { station, lesson, lessonNo, exam } = next
  const isLesson = plan.step === 'lesson' && lesson !== null
  const newKana = !exam && isLesson && lesson.module === 'kana' ? lesson.itemIds : []
  // 浊音、拗音不在 46 个基础字里，不说「点亮」。
  const verb = newKana.every((id) => BASE_KANA_IDS.has(id)) ? '点亮' : '学'
  const title = exam ? '这一站的课都学完了' : newKana.length > 0 ? `今天${verb}这 ${newKana.length} 个` : isLesson ? lesson.titleZh.split('：').at(-1) : lesson || plan.exercises.length > 0 ? plan.titleZh.split('：')[0] : '4 站都考过了'
  const recheck = stats.stations.find((item) => item.recheck === 'due')
  const script = litCount(progress, 'hiragana') === 46 ? 'katakana' : 'hiragana'
  return (
    <main className="st-page st-hub">
      <header className="st-hub-head">
        <h1>日语只读课</h1>
        <Link to="/study/settings" className="st-icon-btn" aria-label="设置"><Settings size={22} aria-hidden /></Link>
      </header>
      <Sheet key={script} script={script} nextIds={newKana} />
      <div className="st-hub-sheet">
        <section className="st-today" aria-label="今天这一课">
          <p className="st-today-where">
            <span>{station.titleZh}{isLesson && !exam && ` · 第 ${lessonNo} 课`}</span>
            {!exam && plan.exercises.length > 0 && <span><span className="st-sr">{spokenPlan(plan, next)}，约 </span>{minutesOf(plan)} 分钟</span>}
          </p>
          <h2>{title}</h2>
          {newKana.length > 0 && (
            <ul className={`st-new ${newKana.length > 6 ? 'is-many' : ''}`} lang="ja" aria-label="今天的新字">
              {newKana.map((id) => <li key={id}><Ja serif>{repo.kanaById.get(id)?.char}</Ja></li>)}
            </ul>
          )}
          {exam ? (
            <>
              <Link className="st-btn is-primary" to={exam.url}>{exam.label} <ArrowRight size={20} aria-hidden /></Link>
              <Link className="st-btn is-plain" to={sessionUrl('recommended')}>先不考，继续学</Link>
            </>
          ) : plan.exercises.length === 0 ? (
            // 一路考试跳过来的人没有学习记录，出不了复习课，直接去读。
            <Link className="st-btn is-primary" to="/study/reader">去读真文 <ArrowRight size={20} aria-hidden /></Link>
          ) : (
            <Link className="st-btn is-primary" to={sessionUrl('recommended')}>{isFirstVisit(progress) ? '开始第 1 课' : '开始今天这一课'} <ArrowRight size={20} aria-hidden /></Link>
          )}
          <RestTip text={stats.gentleRestTipZh} />
        </section>
        {/* 最多一条提醒，免得又堆成一排入口。 */}
        {recheck ? (
          <Link className="st-offer" to={examUrl(recheck.examId)}>
            <span><b>两周到了，看看还认得多少</b><span className="st-sr">复查：{STATIONS.find((entry) => entry.id === recheck.id)?.examTitleZh}</span></span><ArrowRight size={20} aria-hidden />
          </Link>
        ) : canCompareBaseline(progress) && <BaselineOffer />}
        <Journey stats={stats} nowId={station.id} />
      </div>
    </main>
  )
}

/** 五十音图占首页最大的一块，点进去看大图。 */
function Sheet({ script, nextIds }: { script: KanaScript; nextIds: readonly string[] }) {
  const progress = useStudyStore((state) => state.progress)
  const ignition = useIgnition(litIds(progress, script))
  return (
    <Link className="st-home-map st-sheet-link" to="/study/kana">
      <KanaSheet script={script} ignition={ignition} nextIds={nextIds} />
    </Link>
  )
}

const STOP: Record<StationStats['id'], string> = { hiragana: '平假名', kana_all: '片假名', skeleton: '句子', reading: '真文' }

/** 4 站就是 4 段细线，填满多少是这一站学了多少。 */
function Journey({ stats, nowId }: { stats: DashboardStats; nowId: StationStats['id'] }) {
  const done = stats.stations.reduce((sum, item) => sum + item.lessonsDone, 0)
  return (
    <Link className="st-journey" to="/study/courses">
      <span className="st-sr">全部课程，已学 {done} / {curriculumOf().length} 课</span>
      <span className="st-stops" aria-hidden>
        {stats.stations.map(({ id, status, lessonsDone, lessonsTotal }) => (
          <span key={id} className={status === 'cleared' ? 'is-cleared' : id === nowId ? 'is-now' : ''} style={{ '--done': `${(lessonsDone / lessonsTotal) * 100}%` } as CSSProperties}>
            <i /><small>{STOP[id]}</small>
          </span>
        ))}
      </span>
      <ChevronRight size={20} aria-hidden />
    </Link>
  )
}
