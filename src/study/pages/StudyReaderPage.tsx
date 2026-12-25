import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import type { ReadingGenre, ReadingPassage } from '../../generated/content/types.ts'
import { Ja, Segmented, SpeakButton } from '../components/common.tsx'
import { EvidenceSentence } from '../components/exercises/EvidenceSentence.tsx'
import { useEvidence } from '../components/exercises/useEvidence.ts'
import { LinePanel } from '../components/reading/HelpPanels.tsx'
import { PassageView } from '../components/reading/PassageView.tsx'
import { Link } from '../components/Link.tsx'
import { StudyShell } from '../components/StudyShell.tsx'
import { contentRepo as repo, EXAM_RESERVED_PASSAGE_IDS, type UserProgressState } from '../engine/index.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { useReactionTimer } from '../hooks/useReactionTimer.ts'
import { useStudyStore } from '../hooks/useStudyStore.ts'
import { feel } from '../ui/feel.ts'
import { GENRE_LABEL, GENRES, READING_LEVELS } from '../ui/labels.ts'
import { buildReaderPassage, type ReaderPassage } from '../ui/readingExercises.ts'

const readAlone = (progress: UserProgressState, id: string) => progress.items[id]?.hardEvidencePassed ?? false

export function StudyReaderPage() {
  return <StudyShell><Reader /></StudyShell>
}

function Reader() {
  const [query, setQuery] = useSearchParams()
  const level = READING_LEVELS.find((item) => String(item.level) === query.get('level'))?.level ?? 0
  const genre: ReadingGenre | '' = GENRES.find((item) => item === query.get('genre')) ?? ''
  const id = query.get('id')
  const passages = repo.regularPassages.filter((passage) => (level === 0 || passage.level === level) && (genre === '' || passage.genre === genre))

  /** 筛选和当前篇目都放在地址里：刷新、后退、分享都不会丢。 */
  const urlFor = (next: { level?: number; genre?: string; id?: string }) => {
    const merged = { level, genre, ...next }
    const params = new URLSearchParams()
    if (merged.level) params.set('level', String(merged.level))
    if (merged.genre) params.set('genre', merged.genre)
    if (next.id) params.set('id', next.id)
    return `/study/reader${params.size > 0 ? `?${params}` : ''}`
  }

  const reader = useMemo(() => (id ? buildReaderPassage(id) : null), [id])
  if (reader && id) {
    const at = passages.findIndex((passage) => passage.id === id)
    const following = passages[at + 1]
    return <PassageReader key={id} reader={reader} backUrl={urlFor({})} nextUrl={following && urlFor({ id: following.id })} />
  }
  const filter = (next: { level?: number; genre?: string }) => setQuery(new URLSearchParams(urlFor(next).split('?')[1] ?? ''), { replace: true })
  return (
    <main className="st-page">
      <PassageListHead />
      <Segmented label="等级" value={level} onChange={(value) => filter({ level: value })}
        items={[{ value: 0, label: '全部' }, ...READING_LEVELS.map((item) => ({ value: item.level as number, label: `L${item.level}` }))]} />
      <Segmented variant="pills" label="体裁" value={genre} onChange={(value) => filter({ genre: value })}
        items={[{ value: '' as ReadingGenre | '', label: '全部体裁' }, ...GENRES.map((item) => ({ value: item, label: GENRE_LABEL[item] }))]} />
      {passages.length === 0 ? <p className="st-empty">这个等级没有这种体裁，换一个试试。</p> : (
        <ul className="st-passages">{passages.map((passage) => <PassageRow key={passage.id} passage={passage} to={urlFor({ id: passage.id })} />)}</ul>
      )}
    </main>
  )
}

function PassageListHead() {
  usePageTitle('真文')
  const progress = useStudyStore((state) => state.progress)
  const done = repo.regularPassages.filter((passage) => readAlone(progress, passage.id)).length
  return (
    <header className="st-top is-simple">
      <h1>真文</h1>
      <p>{repo.regularPassages.length} 篇分级短文，{done > 0 ? `已独立读懂 ${done} 篇` : '挑一篇直接读，卡住了再求助'}</p>
      <p className="st-fine">另有 {EXAM_RESERVED_PASSAGE_IDS.length} 篇真文留作毕业裸考，平时不剧透。</p>
    </header>
  )
}

function PassageRow({ passage, to }: { passage: ReadingPassage; to: string }) {
  const done = useStudyStore((state) => readAlone(state.progress, passage.id))
  return (
    <li>
      <Link to={to}>
        <span className="st-passage-meta">
          <span>L{passage.level}</span><span>{GENRE_LABEL[passage.genre]}</span>
          {done && <span className="is-done"><Check size={14} strokeWidth={3} aria-hidden /> 独立读懂</span>}
        </span>
        <b>{passage.title_zh}</b>
        <Ja as="p">{passage.ja.replaceAll('／', ' ')}</Ja>
        {(passage.restored_ja || passage.modifier_fold_target.length > 0) && (
          <span className="st-passage-tags">
            {passage.restored_ja && <span>有口语还原</span>}
            {passage.modifier_fold_target.length > 0 && <span>可折叠长修饰</span>}
          </span>
        )}
      </Link>
    </li>
  )
}

function PassageReader({ reader, backUrl, nextUrl }: { reader: ReaderPassage; backUrl: string; nextUrl?: string }) {
  const { guided } = reader
  usePageTitle(guided.titleZh)
  const [showRestored, setShowRestored] = useState(false)
  const [showZh, setShowZh] = useState(false)
  /** 看过就算借助了提示，收起来也算。 */
  const [helped, setHelped] = useState(false)
  // 花括号不能省：有的浏览器 scrollTo 会返回 Promise，被当成清理函数，离开时整页崩掉。
  useEffect(() => { window.scrollTo(0, 0) }, [])
  const { hasRestored } = guided
  return (
    <main className="st-page st-reader">
      <header className="st-reader-bar">
        <Link to={backUrl} className="st-icon-btn" aria-label="返回列表"><ArrowLeft size={22} aria-hidden /></Link>
        <span>L{guided.level} · {GENRE_LABEL[guided.genre]}</span>
        <SpeakButton text={guided.lines.map((line) => line.ja).join('／')} label="听全文" />
      </header>
      <h1 className="st-reading-title">{guided.titleZh}</h1>
      <PassageView genre={guided.genre} lines={guided.lines} />
      <div className="st-help-bar" role="group" aria-label="卡住了再点">
        {hasRestored && (
          <button type="button" aria-expanded={showRestored} onClick={() => { setShowRestored(!showRestored); setHelped(true) }}>
            <small>1</small>{showRestored ? '收起口语还原' : '口语还原'}
          </button>
        )}
        <button type="button" aria-expanded={showZh} onClick={() => { setShowZh(!showZh); setHelped(true) }}>
          {hasRestored && <small>2</small>}{showZh ? '收起中文译文' : '中文译文'}
        </button>
      </div>
      {hasRestored && showRestored && <LinePanel ja title="口语补全成标准日文" lines={guided.lines.map((line) => line.restoredJa)} />}
      {showZh && <LinePanel title="中文译文" lines={guided.lines.map((line) => line.zh)} />}
      <ReaderCheck reader={reader} helped={helped} />
      <footer className="st-reader-foot">
        {guided.sourceName ? <p className="st-fine">出处：<a href={guided.sourceUrl} target="_blank" rel="noreferrer">{guided.sourceName}</a></p> : <p className="st-fine">本站原创短文</p>}
        {nextUrl && <Link className="st-btn is-plain" to={nextUrl}>下一篇 <ArrowRight size={18} aria-hidden /></Link>}
      </footer>
    </main>
  )
}

function ReaderCheck({ reader, helped }: { reader: ReaderPassage; helped: boolean }) {
  const { guided, check } = reader
  const record = useStudyStore((state) => state.record)
  const elapsed = useReactionTimer()
  /** 作答那一刻有没有用过提示；答完再看译文不影响结果。 */
  const [withHelp, setWithHelp] = useState(false)
  const evidence = useEvidence(check, (correct) => {
    setWithHelp(helped)
    feel(correct ? 'right' : 'wrong')
    // 和练习里的顺序一致：先记「读过」，再记理解题。
    record(guided, { correct: true, hintUsed: helped })
    record(check, { correct, rtMs: elapsed(), hintUsed: helped })
  })
  const { result } = evidence
  return (
    <section className="st-check" aria-label="读懂了吗">
      <h2>{check.questionZh}</h2>
      <p className="st-prompt">{check.promptZh}{evidence.needed > 1 && `（连着的 ${evidence.needed} 小块都要点）`}</p>
      <EvidenceSentence size="normal" segments={check.segments} targets={check.targetSegmentIndexes} selected={evidence.selected} revealed={result !== null} onToggle={evidence.toggle} />
      {result === null ? (
        <button type="button" className="st-btn is-primary" disabled={evidence.selected.length === 0} onClick={evidence.confirm}>确认证据</button>
      ) : (
        <div className={`st-check-result ${result ? 'is-correct' : 'is-wrong'}`} role="status">
          <b>{!result ? '依据在红色的地方' : withHelp ? '找对了' : '独立读懂了'}</b>
          <p>答案：{check.answerZh}{result && withHelp && '。这次看过提示，下次不看再读一遍就算独立读懂。'}</p>
        </div>
      )}
    </section>
  )
}
