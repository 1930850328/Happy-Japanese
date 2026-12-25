import { Award } from 'lucide-react'
import { Link } from 'react-router-dom'

import { EXAMS, STATIONS, type ExamEvaluation, type ExamSubMetric } from '../engine/index.ts'
import { useDashboardStats, useStudyStore, type BaselineStage, type ExamOutcome } from '../hooks/useStudyStore.ts'
import { useFinishCue } from '../hooks/useFinishCue.ts'
import type { StudySession } from '../hooks/useStudySession.ts'
import { describeItem, formatSeconds, STATION_GOAL } from '../ui/labels.ts'
import { canCompareBaseline, drillUrl } from '../ui/route.ts'
import { sessionUrl } from '../ui/sessionParams.ts'
import { BaselineOffer, Ja } from './common.tsx'
import { LitSheet } from './LitSheet.tsx'

const SHOWN_WEAK = 12

/** 「长得像的字」有单独的线，其余各项用整场的及格线作参照。 */
function partLine({ examId }: ExamEvaluation, { part, total }: ExamSubMetric): number {
  if (part === 'confusable') return examId === 'exam_hiragana' ? total - 1 : Math.ceil(total * 0.85)
  return Math.ceil(total * EXAMS[examId].passRatio)
}

function headline({ evaluation, isRecheck, passedBefore }: ExamOutcome, reachedScore: boolean): { title: string; note: string } {
  if (evaluation.passed) return isRecheck ? { title: '两周后还认得', note: '复查通过，这一站学过的都算稳了。' } : { title: '过了', note: passedBefore ? '又过了一次。' : `${EXAMS[evaluation.examId].titleZh}，通过。` }
  if (isRecheck) return { title: '忘了一点，很正常', note: '上次考过的资格还在。补一下，随时再查。' }
  return { title: '还差一点', note: reachedScore ? '总分够了，只是「长得像的字」还不够稳。' : `要对 ${Math.round(EXAMS[evaluation.examId].passRatio * 100)}% 才算过。不拦你，想接着学也行。` }
}

export function ExamResult({ outcome }: { outcome: ExamOutcome }) {
  const { evaluation } = outcome
  const { examId, passed, scorePercent, subMetrics, weakItemIds } = evaluation
  const stats = useDashboardStats()
  const canCompare = useStudyStore((state) => canCompareBaseline(state.progress))
  const { title, note } = headline(outcome, scorePercent >= EXAMS[examId].passRatio * 100)
  const correct = subMetrics.reduce((sum, item) => sum + item.correct, 0)
  const total = subMetrics.reduce((sum, item) => sum + item.total, 0)
  const graduated = stats.stations.every((station) => station.status === 'cleared')
  const next = stats.currentStation
  /** 考过假名，整张表一起亮。 */
  const litScript = !passed || outcome.passedBefore ? null : examId === 'exam_hiragana' ? 'hiragana' : examId === 'exam_kana_all' ? 'katakana' : null
  useFinishCue(litScript ? 46 : 0, passed)
  const skipped = passed && !outcome.passedBefore ? stats.stations.slice(0, STATIONS.findIndex((station) => station.examId === examId)).filter((station) => !station.exam?.passed) : []
  return (
    <>
      <div className="st-body is-centered st-result">
        {litScript && <LitSheet script={litScript} />}
        <div className={`st-score ${passed ? 'is-passed' : ''}`}>
          <div><h1>{title}</h1><p>{note}</p></div>
          <p className="st-score-number"><b>{scorePercent}</b>分<small>{correct} / {total} 题</small></p>
        </div>
        {evaluation.reflexBadge && evaluation.confusableAvgRtMs !== null && (
          <p className="st-honor"><Award size={26} aria-hidden /><span><b>条件反射</b>长得像的字，平均 {formatSeconds(evaluation.confusableAvgRtMs)} 就认出来了</span></p>
        )}
        <ul className="st-metrics" aria-label="分项成绩">
          {subMetrics.map((metric) => {
            const ok = metric.correct >= partLine(evaluation, metric)
            return (
              <li key={metric.part} className={ok ? 'is-ok' : ''}>
                <span>{metric.titleZh}</span><b>{metric.correct} / {metric.total}</b><em>{ok ? '达标' : '还不稳'}</em>
                <i aria-hidden><span style={{ width: `${metric.percent}%` }} /></i>
              </li>
            )
          })}
        </ul>
        {passed && !outcome.isRecheck && (
          <p className="st-fine">
            {skipped.length > 0 && `前面的「${skipped.map((station) => station.titleZh).join('、')}」一并算过，不用再学。`}
            14 天后会请你回来复查一次，还认得才算稳了。
          </p>
        )}
        {weakItemIds.length > 0 && (
          <section>
            <h2 className="st-section-title">先补这几个</h2>
            <ul className="st-weak">
              {weakItemIds.slice(0, SHOWN_WEAK).map((id) => {
                const { ja, noteZh } = describeItem(id)
                return <li key={id}>{ja ? <Ja serif>{ja}</Ja> : <span>《{noteZh}》</span>}</li>
              })}
            </ul>
            {weakItemIds.length > SHOWN_WEAK && <p className="st-fine">还有 {weakItemIds.length - SHOWN_WEAK} 个，补完这些再说。</p>}
            {examId === 'exam_reading' && <p className="st-fine">考过的文章不公布答案；特训会换成同一类的其他短文。</p>}
          </section>
        )}
        {passed && !graduated && <p className="st-next-goal"><small>下一站 · {next.titleZh}</small>{STATION_GOAL[next.id]}</p>}
        {passed && canCompare && <BaselineOffer />}
      </div>
      <div className="st-dock"><div className="st-dock-inner">
        {passed ? (
          <>
            {graduated ? <Link className="st-btn is-primary" to="/study/reader">去读真文</Link> : <Link className="st-btn is-primary" to={sessionUrl('recommended')}>进入下一站：{next.titleZh}</Link>}
            <div className="st-btn-row">
              {weakItemIds.length > 0 && <Link className="st-btn is-plain" to={drillUrl(examId)}>3 分钟补错题</Link>}
              <Link className="st-btn is-plain" to="/study">回首页</Link>
            </div>
          </>
        ) : (
          <>
            <Link className="st-btn is-primary" to={drillUrl(examId)}>3 分钟定向补弱特训</Link>
            <div className="st-btn-row">
              <Link className="st-btn is-plain" to={sessionUrl('recommended')}>继续下一课</Link>
              <Link className="st-btn is-plain" to="/study">回首页</Link>
            </div>
          </>
        )}
      </div></div>
    </>
  )
}

export function BaselineResult({ stage, session }: { stage: BaselineStage; session: StudySession }) {
  const { before, after } = useStudyStore((state) => state.progress.baselineAnswers)
  const { baseline } = useDashboardStats()
  const rows = session.plan.exercises.flatMap((exercise) => (exercise.kind === 'skeleton_evidence' ? [exercise] : []))
  const isRight = (answers: typeof before, id: string) => answers.find((answer) => answer.sentenceId === id)?.correct ?? false
  const mark = (right: boolean) => <span className={right ? 'is-right' : ''}>{right ? '看懂了' : '没看懂'}</span>
  const first = stage === 'before'
  return (
    <>
      <div className="st-body is-centered st-result">
        <h1>{first ? '底子留好了' : '前后对比'}</h1>
        {first ? (
          <>
            <p className="st-lead">这 3 句你现在看懂了 {baseline.beforeCorrect} 句。</p>
            <p>哪句对哪句错先不说。等你考过一站，再答一次同样的 3 句，跟今天的自己比。</p>
          </>
        ) : (
          <>
            <p className="st-lead">学之前看懂 {baseline.beforeCorrect} 句，现在 {baseline.afterCorrect} 句。</p>
            <table className="st-compare">
              <thead><tr><th>同样的 3 句</th><th>学之前</th><th>现在</th></tr></thead>
              <tbody>
                {rows.map(({ sentenceId, ja, zh }) => (
                  <tr key={sentenceId}>
                    <td><Ja serif>{ja}</Ja>{isRight(after, sentenceId) && <small>{zh}</small>}</td>
                    <td>{mark(isRight(before, sentenceId))}</td><td>{mark(isRight(after, sentenceId))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {baseline.afterCorrect !== baseline.total && <p className="st-fine">没看懂的先不揭晓。这几句靠的是「句子骨架」，学到那一站再来比一次。</p>}
          </>
        )}
      </div>
      <div className="st-dock"><div className="st-dock-inner">
        <Link className="st-btn is-primary" to={sessionUrl('recommended')}>{first ? '开始第 1 课' : '继续下一课'}</Link>
        <Link className="st-btn is-plain" to="/study">回首页</Link>
      </div></div>
    </>
  )
}
