import { ArrowRight, Settings } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { BaselineOffer, Ja, RestTip } from '../components/common.tsx'
import { KanaMap } from '../components/KanaMap.tsx'
import { StudyShell } from '../components/StudyShell.tsx'
import { contentRepo as repo, curriculumOf, STATIONS, type SessionPlan } from '../engine/index.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { planSession, useDashboardStats, useStudyStore } from '../hooks/useStudyStore.ts'
import { litCount } from '../ui/kanaChart.ts'
import { canCompareBaseline, examUrl, findNextStep, isFirstVisit, type NextStep } from '../ui/route.ts'
import { sessionUrl } from '../ui/sessionParams.ts'

export function StudyHomePage() {
  usePageTitle('学习')
  return <StudyShell><Home /></StudyShell>
}

/** 每题按 8 秒粗估，只用来说「约几分钟」。 */
const minutesOf = (plan: SessionPlan) => Math.max(1, Math.round((plan.exercises.length * 8) / 60))

const NEW_ITEM: Record<string, string> = { kana: '个新字', skeleton: '个句子骨架', vocab: '个词', reading: '篇短文' }

/** 今天这一节在做什么，一句话说完。 */
function summaryOf(plan: SessionPlan, { lesson }: NextStep): string {
  const time = `约 ${minutesOf(plan)} 分钟`
  if (plan.step !== 'lesson' || !lesson) return `复习加读句子，不学新的 · ${time}`
  const hasReview = plan.exercises.some((exercise) => exercise.phase === 'warmup')
  return `${hasReview ? '先复习，再学' : '学'} ${lesson.itemIds.length} ${NEW_ITEM[lesson.module]} · ${time}`
}

/** 首页只回答一件事：今天学什么。其余都收进「全部课程」和「设置」。 */
function Home() {
  const stats = useDashboardStats()
  const progress = useStudyStore((state) => state.progress)
  const [now] = useState(() => Date.now())
  const plan = useMemo(() => planSession({ mode: 'recommended', now }, progress), [now, progress])
  const next = findNextStep(stats, progress)
  const { station, lesson, lessonNo, exam } = next
  const isNew = isFirstVisit(progress)
  const isLesson = plan.step === 'lesson' && lesson !== null
  const glyphs = !exam && isLesson && lesson.module === 'kana' ? lesson.itemIds.map((id) => repo.kanaById.get(id)?.char).join(' ') : ''
  const title = exam ? '这一站的课都学完了' : isLesson ? lesson.titleZh.split('：').at(-1) : lesson || plan.exercises.length > 0 ? plan.titleZh.split('：')[0] : '4 站都考过了'
  const recheck = stats.stations.find((item) => item.recheck === 'due')
  const script = litCount(progress, 'hiragana') === 46 ? 'katakana' : 'hiragana'
  const lessonsDone = stats.stations.reduce((sum, item) => sum + item.lessonsDone, 0)
  return (
    <main className="st-page st-home">
      <header className="st-home-head">
        <h1>日语只读课</h1>
        <Link to="/study/settings" className="st-icon-btn" aria-label="设置"><Settings size={22} aria-hidden /></Link>
      </header>
      <section className="st-today" aria-label="今天这一课">
        <p className="st-today-where">{station.titleZh}{isLesson && !exam && ` · 第 ${lessonNo} 课`}</p>
        {glyphs && <Ja serif as="p" className="st-today-kana">{glyphs}</Ja>}
        <h2>{title}</h2>
        {!exam && plan.exercises.length > 0 && <p className="st-today-note">{summaryOf(plan, next)}</p>}
        {exam ? (
          <>
            <Link className="st-btn is-primary" to={exam.url}>{exam.label} <ArrowRight size={20} aria-hidden /></Link>
            <Link className="st-btn is-plain" to={sessionUrl('recommended')}>先不考，继续学</Link>
          </>
        ) : plan.exercises.length === 0 ? (
          // 一路考试跳过来的人没有学习记录，出不了复习课，直接去读。
          <Link className="st-btn is-primary" to="/study/reader">去读真文 <ArrowRight size={20} aria-hidden /></Link>
        ) : (
          <Link className="st-btn is-primary" to={sessionUrl('recommended')}>{isNew ? '开始第 1 课' : '开始今天这一课'} <ArrowRight size={20} aria-hidden /></Link>
        )}
        <RestTip text={stats.gentleRestTipZh} />
      </section>
      {/* 最多一条提醒，免得又堆成一排入口。 */}
      {recheck ? (
        <Link className="st-offer" to={examUrl(recheck.examId)}>
          <span><b>两周到了，看看还认得多少</b>复查：{STATIONS.find((entry) => entry.id === recheck.id)?.examTitleZh}</span><ArrowRight size={20} aria-hidden />
        </Link>
      ) : canCompareBaseline(progress) && <BaselineOffer />}
      <Link className="st-home-map" to="/study/kana">
        <span className="st-home-row"><b>五十音图</b><span>{script === 'hiragana' ? '平假名' : '片假名'}亮了 {litCount(progress, script)} / 46</span><ArrowRight size={18} aria-hidden /></span>
        <KanaMap script={script} />
      </Link>
      <Link className="st-home-row is-link" to="/study/courses">
        <b>全部课程</b><span>已学 {lessonsDone} / {curriculumOf().length} 课</span><ArrowRight size={18} aria-hidden />
      </Link>
    </main>
  )
}
