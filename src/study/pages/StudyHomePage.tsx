import { ArrowRight, BookOpenText, Check, ChevronRight, Clock3, RotateCcw, Settings, Sparkles, type LucideIcon } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'

import type { KanaScript } from '../../generated/content/types.ts'
import { BaselineOffer, Ja, RestTip } from '../components/common.tsx'
import { KanaHouse, NightSky } from '../components/KanaHouse.tsx'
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
  return <StudyShell tone="dusk"><Home /></StudyShell>
}

/** 每题按 8 秒粗估，只用来说「约几分钟」。 */
const minutesOf = (plan: SessionPlan) => Math.max(1, Math.round((plan.exercises.length * 8) / 60))

const NEW_ITEM: Record<string, { unit: string; short: string }> = {
  kana: { unit: '个新字', short: '新字' }, skeleton: { unit: '个句子骨架', short: '骨架' }, vocab: { unit: '个词', short: '新词' }, reading: { unit: '篇短文', short: '短文' },
}

interface Step { icon: LucideIcon; label: string }

/** 这一节分几步，画成小图标；读屏软件听到的是一句完整的话。 */
function flowOf(plan: SessionPlan, { lesson }: NextStep): { steps: Step[]; spoken: string } {
  const has = (phase: string) => plan.exercises.some((exercise) => exercise.phase === phase)
  const time = `约 ${minutesOf(plan)} 分钟`
  const review: Step = { icon: RotateCcw, label: '复习' }
  const read: Step = { icon: BookOpenText, label: '读一读' }
  if (plan.step !== 'lesson' || !lesson) return { steps: has('read') ? [review, read] : [review], spoken: `复习加读句子，不学新的 · ${time}` }
  const { unit, short } = NEW_ITEM[lesson.module]
  const count = lesson.itemIds.length
  return {
    steps: [...(has('warmup') ? [review] : []), { icon: Sparkles, label: `${short} ${count}` }, ...(has('read') ? [read] : [])],
    spoken: `${has('warmup') ? '先复习，再学' : '学'} ${count} ${unit} · ${time}`,
  }
}

/** 首页只回答一件事：今天点亮哪几盏灯。其余都收进大图、「全部课程」和「设置」。 */
function Home() {
  const stats = useDashboardStats()
  const progress = useStudyStore((state) => state.progress)
  const [now] = useState(() => Date.now())
  const plan = useMemo(() => planSession({ mode: 'recommended', now }, progress), [now, progress])
  const next = findNextStep(stats, progress)
  const { station, lesson, lessonNo, exam } = next
  const isLesson = plan.step === 'lesson' && lesson !== null
  const newKana = !exam && isLesson && lesson.module === 'kana' ? lesson.itemIds : []
  // 浊音、拗音不在 46 扇窗里，不说「点亮」。
  const verb = newKana.every((id) => BASE_KANA_IDS.has(id)) ? '点亮' : '学'
  const title = exam ? '这一站的课都学完了' : newKana.length > 0 ? `今天${verb}这 ${newKana.length} 个` : isLesson ? lesson.titleZh.split('：').at(-1) : lesson || plan.exercises.length > 0 ? plan.titleZh.split('：')[0] : '4 站都考过了'
  const recheck = stats.stations.find((item) => item.recheck === 'due')
  const script = litCount(progress, 'hiragana') === 46 ? 'katakana' : 'hiragana'
  const flow = !exam && plan.exercises.length > 0 ? flowOf(plan, next) : null
  return (
    <main className="st-page st-hub">
      <header className="st-hub-head">
        <h1>日语只读课</h1>
        <Link to="/study/settings" className="st-icon-btn" aria-label="设置"><Settings size={22} aria-hidden /></Link>
      </header>
      <Scene key={script} script={script} nextIds={newKana} />
      <div className="st-hub-sheet">
        <section className="st-today" aria-label="今天这一课">
          <div className="st-today-head">
            <p className="st-today-where">{station.titleZh}{isLesson && !exam && ` · 第 ${lessonNo} 课`}</p>
            <h2>{title}</h2>
          </div>
          {newKana.length > 0 && (
            <ul className="st-unlit" lang="ja" aria-label="今天的新字">
              {newKana.map((id, at) => <li key={id} style={{ '--n': at } as CSSProperties}><Ja serif>{repo.kanaById.get(id)?.char}</Ja></li>)}
            </ul>
          )}
          {flow && (
            <div className="st-flow">
              <span className="st-sr">{flow.spoken}</span>
              {flow.steps.map(({ icon: Icon, label }) => <span key={label} aria-hidden><Icon size={17} />{label}</span>)}
              <span className="is-time" aria-hidden><Clock3 size={15} />{minutesOf(plan)} 分钟</span>
            </div>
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

/** 夜里的五十音旅馆，点进去看大图。 */
function Scene({ script, nextIds }: { script: KanaScript; nextIds: readonly string[] }) {
  const progress = useStudyStore((state) => state.progress)
  const ignition = useIgnition(litIds(progress, script))
  return (
    <Link className="st-home-map st-scene" to="/study/kana">
      <NightSky warmth={ignition.shown / 46} />
      <span className="st-scene-count"><span className="st-sr">五十音图，{script === 'hiragana' ? '平假名' : '片假名'}</span><small>亮了 </small><b key={ignition.shown}>{ignition.shown}</b><small> / 46</small></span>
      <KanaHouse script={script} ignition={ignition} nextIds={nextIds} />
    </Link>
  )
}

const STOP: Record<StationStats['id'], { glyph: string; label: string }> = {
  hiragana: { glyph: 'あ', label: '平假名' }, kana_all: { glyph: 'ア', label: '片假名' }, skeleton: { glyph: 'は', label: '句子' }, reading: { glyph: '文', label: '真文' },
}

/** 4 站画成一条线，圆环是这一站学了多少。 */
function Journey({ stats, nowId }: { stats: DashboardStats; nowId: StationStats['id'] }) {
  const done = stats.stations.reduce((sum, item) => sum + item.lessonsDone, 0)
  return (
    <Link className="st-journey" to="/study/courses">
      <span className="st-sr">全部课程，已学 {done} / {curriculumOf().length} 课</span>
      <span className="st-stops" aria-hidden>
        {stats.stations.map(({ id, status, lessonsDone, lessonsTotal }) => (
          <span key={id} className={status === 'cleared' ? 'is-cleared' : id === nowId ? 'is-now' : ''} style={{ '--done': `${(lessonsDone / lessonsTotal) * 100}%` } as CSSProperties}>
            <i lang="ja">{status === 'cleared' ? <Check size={18} strokeWidth={3} /> : STOP[id].glyph}</i><small>{STOP[id].label}</small>
          </span>
        ))}
      </span>
      <ChevronRight size={20} aria-hidden />
    </Link>
  )
}
