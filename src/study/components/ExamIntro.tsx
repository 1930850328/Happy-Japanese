import { Link } from 'react-router-dom'

import { EXAMS, type ExamId, type SessionPlan } from '../engine/index.ts'
import { Dock, DockButton } from './exercises/Dock.tsx'

const RULES: Partial<Record<ExamId, string>> = {
  exam_hiragana: '「长得像的字」最多错 1 题，会悄悄计时：平均 1 秒内认出，另有荣誉标',
  exam_kana_all: '「长得像的片假名和汉字」这一项要答对 85%',
  exam_reading: '这 5 篇专门留给考试，平时哪里都看不到',
}

/** 开考前说清楚规则；从这里点开始才计时。 */
export function ExamIntro({ examId, plan, onStart }: { examId: ExamId; plan: SessionPlan; onStart: () => void }) {
  const { titleZh, parts, passRatio } = EXAMS[examId]
  return (
    <>
      <div className="st-body is-centered st-exam-intro">
        <h1>{titleZh}</h1>
        <p className="st-lead">{plan.exercises.length} 题，对 {Math.round(passRatio * 100)}% 算过。</p>
        <ul className="st-exam-parts">
          {parts.map((part) => <li key={part.part}><span>{part.titleZh}</span><b>{part.count} 题</b></li>)}
        </ul>
        <ul className="st-rules">
          <li>全程没有提示，做完才公布结果</li>
          {RULES[examId] && <li>{RULES[examId]}</li>}
          <li>没过也不拦你：可以接着学，随时能再考</li>
        </ul>
      </div>
      <Dock>
        <DockButton enter onClick={onStart}>开始考试</DockButton>
        <Link className="st-btn is-plain" to="/study">先不考</Link>
      </Dock>
    </>
  )
}

export function BaselineIntro({ again, onStart }: { again: boolean; onStart: () => void }) {
  return (
    <>
      <div className="st-body is-centered st-exam-intro">
        <h1>{again ? '还是那 3 句话' : '学之前，先留个底'}</h1>
        <p className="st-lead">{again ? '和学之前一模一样，看看这次能对几句。' : '3 句话，看不懂很正常，凭感觉猜就行。'}</p>
        <ul className="st-rules">
          <li>每句先选意思，再点出你觉得决定意思的那几个字</li>
          <li>两步都对才算对</li>
          <li>{again ? '做完就能看到前后对比' : '先不公布答案，免得下次对比不准'}</li>
        </ul>
      </div>
      <Dock>
        <DockButton enter onClick={onStart}>{again ? '开始' : '开始猜'}</DockButton>
        <Link className="st-btn is-plain" to="/study">{again ? '以后再说' : '不用了，回首页'}</Link>
      </Dock>
    </>
  )
}
