import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { contentRepo as repo, curriculumOf, EXAM_RESERVED_PASSAGE_IDS } from '../../engine/index.ts'
import { useStudyStore } from '../../hooks/useStudyStore.ts'
import { sessionUrl } from '../../ui/sessionParams.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { StationRoad } from './StationRoad.tsx'

/** 父は酒を飲まない。 三个汉字全认识，意思却刚好相反。 */
const TRIAL_SENTENCE_ID = 'sk_021_2'
const FIRST_LESSON_KANA = curriculumOf()[0].itemIds.map((id) => repo.kanaById.get(id)?.char ?? '')

const FACTS: { title: string; note: string }[] = [
  { title: '只练看懂', note: '不考听、说、写，也不考汉字怎么念。汉字你本来就认识。' },
  { title: '学完能做到', note: '短内容直接看懂；长内容查少量词能读。' },
  { title: '隔天还认得才算数', note: '当天答对只记「今天认过」。隔天、隔周再认得，才往上升。' },
  { title: '想学多久学多久', note: '没有每日上限，也不用打卡。不用注册，进度存在这台设备上。' },
]

function Trial() {
  const [picked, setPicked] = useState<string | null>(null)
  const sentence = repo.sentenceById.get(TRIAL_SENTENCE_ID)
  if (!sentence) return null
  const { ja, zh, contrast_ja: contrastJa, contrast_zh: contrastZh, evidence_span: key } = sentence
  const at = ja.indexOf(key)
  const done = picked !== null
  return (
    <section className={`st-trial ${done ? 'is-done' : ''}`} aria-label="先猜一句">
      <Ja serif as="p" className="st-trial-ja">{ja.slice(0, at)}{done ? <mark>{key}</mark> : key}{ja.slice(at + key.length)}</Ja>
      {!done ? (
        <>
          <p className="st-prompt">这句是什么意思？没学过也猜一下</p>
          <div className="st-trial-options">
            {[contrastZh, zh].map((option) => <button key={option} type="button" onClick={() => setPicked(option)}>{option}</button>)}
          </div>
        </>
      ) : (
        <div className="st-trial-answer" role="status">
          <h2>{picked === zh ? '猜对了：' : '其实是：'}{zh}</h2>
          <p>只看汉字 <Ja>父・酒・飲</Ja>，会以为爸爸喝酒。说「不」的是句尾那 2 个假名：<Ja serif className="st-key">{key}</Ja>。</p>
          <dl>
            <div><dt><Ja serif>{contrastJa}</Ja></dt><dd>{contrastZh}</dd></div>
            <div><dt><Ja serif>{ja}</Ja></dt><dd><b>{zh}</b></dd></div>
          </dl>
          <p className="st-trial-foot"><span>这门课教的，就是汉字之外的这些字。</span><SpeakButton text={ja} /></p>
        </div>
      )}
    </section>
  )
}

export function FirstVisit() {
  const baseline = useStudyStore((state) => state.progress.baselineAnswers.before)
  return (
    <>
      <header className="st-first-head">
        <p>日语只读课</p>
        <h1>汉字都认识，<br />为什么还是会看反？</h1>
      </header>
      <Trial />
      <div className="st-first-go">
        <Link className="st-btn is-primary" to={sessionUrl('recommended')}>从第 1 课开始 <ArrowRight size={20} aria-hidden /></Link>
        <p>零基础就行。第 1 课只学 {FIRST_LESSON_KANA.length} 个假名：<Ja serif>{FIRST_LESSON_KANA.join(' ')}</Ja></p>
      </div>

      <section className="st-facts">
        <h2 className="st-section-title">先把话说清楚</h2>
        <dl>{FACTS.map(({ title, note }) => <div key={title}><dt>{title}</dt><dd>{note}</dd></div>)}</dl>
        <p className="st-fine">
          全部内容：{repo.moduleIds.kana.length} 个假名和组合、{repo.moduleIds.skeleton.length} 个句子骨架、{repo.vocabByTier.get('core')?.length} 个必学词、{repo.regularPassages.length} 篇短文，另留 {EXAM_RESERVED_PASSAGE_IDS.length} 篇给毕业考。
        </p>
      </section>

      {baseline.length === 0 ? (
        <Link className="st-offer" to={sessionUrl('baseline')}>
          <span><b>可选：学之前先留个底</b>猜 3 句话，以后跟今天的自己比</span><ArrowRight size={20} aria-hidden />
        </Link>
      ) : <p className="st-kept">学之前的底子已经留好：3 句对了 {baseline.filter((answer) => answer.correct).length} 句。</p>}

      <StationRoad title="一共 4 站，顺着走就行" collapsed />
    </>
  )
}
