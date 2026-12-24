import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'

import { BaselineOffer, MasteryCounts } from '../components/common.tsx'
import { StationRoad } from '../components/home/StationRoad.tsx'
import { StudyShell } from '../components/StudyShell.tsx'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { useDashboardStats, useStudyStore } from '../hooks/useStudyStore.ts'
import { canCompareBaseline, isFirstVisit } from '../ui/route.ts'
import { sessionUrl } from '../ui/sessionParams.ts'

export function StudyCoursesPage() {
  usePageTitle('全部课程')
  return <StudyShell><Courses /></StudyShell>
}

function Courses() {
  const progress = useStudyStore((state) => state.progress)
  const { mastery } = useDashboardStats()
  const baseline = progress.baselineAnswers.before
  return (
    <main className="st-page st-home">
      <header className="st-sub-head">
        <Link to="/study" className="st-icon-btn" aria-label="回首页"><ArrowLeft size={22} aria-hidden /></Link>
        <h1>全部课程</h1>
      </header>
      <p className="st-fine st-chart-note">一共 4 站。照首页的按钮学就行；想挑着学、或考试跳过，都在这里。</p>
      <StationRoad />
      {mastery.unseen < mastery.total && <MasteryCounts counts={mastery} explain />}
      {canCompareBaseline(progress) && <BaselineOffer />}
      {isFirstVisit(progress) && (baseline.length === 0 ? (
        <Link className="st-offer" to={sessionUrl('baseline')}>
          <span><b>可选：学之前先留个底</b>猜 3 句话，以后跟今天的自己比</span><ArrowRight size={20} aria-hidden />
        </Link>
      ) : <p className="st-kept">学之前的底子已经留好：3 句对了 {baseline.filter((answer) => answer.correct).length} 句。</p>)}
    </main>
  )
}
