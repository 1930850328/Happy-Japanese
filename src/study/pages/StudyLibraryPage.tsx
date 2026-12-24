import * as Dialog from '@radix-ui/react-dialog'
import { ExternalLink, Search, X } from 'lucide-react'
import { useDeferredValue, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'

import type { ConfusableScript, KanaItem, KanaScript, SkeletonPoint, VocabCategory } from '../../generated/content/types.ts'
import { Ja, LevelTag, MasteryCounts, Segmented, SpeakButton } from '../components/common.tsx'
import { StudyShell } from '../components/StudyShell.tsx'
import { contentRepo as repo, PRACTICE_SENTENCES, levelOf, romajiLabel, vocabTierOf, type VocabTier } from '../engine/index.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { useDashboardStats, useStudyStore } from '../hooks/useStudyStore.ts'
import { CATEGORIES, CATEGORY_LABEL, GENRE_LABEL, TIER_LABEL, TIERS } from '../ui/labels.ts'
import { foldText, matches } from '../ui/searchText.ts'

const SECTIONS = ['kana', 'confusable', 'skeleton', 'vocab'] as const
type Section = (typeof SECTIONS)[number]
const SECTION_ITEMS: { value: Section; label: string; note: string; placeholder: string }[] = [
  { value: 'kana', label: '假名', note: `${repo.kana.groups.length} 组`, placeholder: '搜假名、读音或来源汉字' },
  { value: 'confusable', label: '易混与规则', note: `${repo.kana.confusables.length} 组 + ${repo.kana.rules.length} 条`, placeholder: '搜假名、口诀或规则' },
  { value: 'skeleton', label: '骨架', note: `${repo.skeleton.points.length} 点`, placeholder: '搜助词、词尾或意思' },
  { value: 'vocab', label: '词表与素材', note: `${repo.vocab.items.length} 词`, placeholder: '搜日文、读音或中文意思' },
]

export function StudyLibraryPage() {
  usePageTitle('图鉴')
  return <StudyShell><LibraryView /></StudyShell>
}

function LibraryView() {
  const [params, setParams] = useSearchParams()
  const section = SECTIONS.find((item) => item === params.get('tab')) ?? 'kana'
  const [text, setText] = useState('')
  const query = useDeferredValue(foldText(text))
  const placeholder = SECTION_ITEMS.find((item) => item.value === section)?.placeholder
  return (
    <main className="st-page">
      <header className="st-top is-simple"><h1>图鉴</h1><p>忘了就来查，不用背。</p></header>
      <Segmented label="图鉴分区" items={SECTION_ITEMS} value={section} onChange={(tab) => setParams({ tab }, { replace: true })} />
      <label className="st-search">
        <Search size={18} aria-hidden />
        <input type="search" value={text} placeholder={placeholder} aria-label={placeholder} autoComplete="off" onChange={(event) => setText(event.target.value)} />
      </label>
      {section === 'kana' && <KanaSection query={query} />}
      {section === 'confusable' && <ConfusableSection query={query} />}
      {section === 'skeleton' && <SkeletonSection query={query} />}
      {section === 'vocab' && <VocabSection query={query} />}
    </main>
  )
}

const Empty = () => <p className="st-empty">没有找到，换个词试试。</p>

const ItemLevel = ({ id }: { id: string }) => <LevelTag level={useStudyStore((state) => levelOf(state.progress, id))} />

/** 第 3 句留给阶段考试，图鉴里不提前露出。 */
const practiceSentences = (pointId: string) => (repo.sentencesByPoint.get(pointId) ?? []).slice(0, PRACTICE_SENTENCES)

// ---------------------------------------------------------------- 假名

const KANA_FILTERS: { value: KanaScript | ''; label: string }[] = [
  { value: '', label: '全部' }, { value: 'hiragana', label: '平假名' }, { value: 'katakana', label: '片假名' },
]

/** 读音按开头匹配：搜 a 不会把所有含 a 的读音都带出来。 */
const kanaMatches = (item: KanaItem, query: string) =>
  query === '' ||
  item.accepted_romaji.some((romaji) => romaji.startsWith(query)) ||
  foldText(item.char).includes(query) ||
  item.origin_kanji === query ||
  (query.length > 1 && matches(query, [item.mnemonic_zh, item.note]))

function KanaSection({ query }: { query: string }) {
  const [script, setScript] = useState<KanaScript | ''>('')
  const progress = useStudyStore((state) => state.progress)
  const groups = repo.kana.groups
    .filter((group) => script === '' || group.script === script)
    .map((group) => ({ group, items: (repo.kanaByGroup.get(group.id) ?? []).filter((item) => kanaMatches(item, query)) }))
    .filter(({ items }) => items.length > 0)
  return (
    <>
      <Segmented variant="pills" label="平假名或片假名" items={KANA_FILTERS} value={script} onChange={setScript} />
      <p className="st-legend"><span className="is-solid">稳了</span><span className="is-next_day">隔天还认得</span><span className="is-seen_today">今天认过</span><span className="is-rare">虚线框：很少见，认得即可</span></p>
      {groups.length === 0 && <Empty />}
      {groups.map(({ group, items }) => (
        <section key={group.id} className="st-lib-group">
          <h2>{group.script === 'hiragana' ? '平' : '片'}{group.order_no > 11 ? group.order_no - 11 : group.order_no}<span>{group.title_zh}</span></h2>
          <div className="st-kana-grid">
            {items.map((item) => (
              <DetailDialog key={item.id} title={`${item.char} 的说明`} trigger={
                <button type="button" className={`st-kana-tile is-${levelOf(progress, item.id)} ${item.tier === 'rare' ? 'is-rare' : ''}`}>
                  <Ja serif>{item.char}</Ja><small>{item.category === 'chouon' ? '拉长' : item.category === 'sokuon' ? '停一拍' : item.romaji}</small>
                </button>
              }>
                <KanaDetail item={item} />
              </DetailDialog>
            ))}
          </div>
        </section>
      ))}
    </>
  )
}

function KanaDetail({ item }: { item: KanaItem }) {
  return (
    <div className="st-kana-detail">
      <div className="st-kana-detail-head"><Ja serif>{item.char}</Ja><div><b>{romajiLabel(item)}</b><SpeakButton text={item.char} /></div></div>
      <p className="st-kana-tags">
        <span>{item.tier === 'core' ? '常用' : '少见'}</span>
        {item.tier === 'core' && <ItemLevel id={item.id} />}
        {item.pair_char && <span>{item.script === 'hiragana' ? '片假名' : '平假名'} <Ja serif>{item.pair_char}</Ja></span>}
        {item.origin_kanji && <span>来自 <Ja serif>{item.origin_kanji}</Ja></span>}
      </p>
      <p className="st-mnemonic">{item.mnemonic_zh}</p>
      {item.note && <p className="st-fine">{item.note}</p>}
    </div>
  )
}

function DetailDialog({ title, trigger, children }: { title: string; trigger: ReactNode; children: ReactNode }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="st-overlay" />
        <Dialog.Content className="st-root st-sheet" aria-describedby={undefined}>
          <Dialog.Title className="st-sr">{title}</Dialog.Title>
          {children}
          <Dialog.Close className="st-icon-btn st-sheet-close" aria-label="关闭"><X size={20} aria-hidden /></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

// ---------------------------------------------------------------- 易混与规则

const CONFUSABLE_FILTERS: { value: ConfusableScript | ''; label: string }[] = [
  { value: '', label: '全部' }, { value: 'hiragana', label: '平假名' }, { value: 'katakana', label: '片假名' }, { value: 'kanji_lookalike', label: '假名撞汉字' },
]

function ConfusableSection({ query }: { query: string }) {
  const [script, setScript] = useState<ConfusableScript | ''>('')
  const entries = repo.kana.confusables.filter(
    (entry) => (script === '' || entry.script === script) && matches(query, [...entry.members, entry.distinguish_tip_zh, ...entry.contrast_examples]),
  )
  const rules = script === '' ? repo.kana.rules.filter((rule) => matches(query, [rule.title_zh, rule.explanation_zh, rule.pitfall_zh, ...rule.examples])) : []
  return (
    <>
      <Segmented variant="pills" label="易混类型" items={CONFUSABLE_FILTERS} value={script} onChange={setScript} />
      {entries.length + rules.length === 0 && <Empty />}
      <ul className="st-lib-list is-two">
        {entries.map((entry) => (
          <li key={entry.id}>
            <p className="st-versus" lang="ja">{entry.members.map((member, index) => <span key={member}>{index > 0 && <i>/</i>}{member}</span>)}{entry.script === 'kanji_lookalike' && <em lang="zh-CN">假名撞汉字</em>}</p>
            <p>{entry.distinguish_tip_zh}</p>
            <p className="st-fine">{entry.contrast_examples.join('　')}</p>
          </li>
        ))}
      </ul>
      {rules.length > 0 && (
        <>
          <h2 className="st-section-title">{rules.length} 条读音规则</h2>
          <ul className="st-lib-list">
            {rules.map((rule) => (
              <li key={rule.id}>
                <h3>{rule.order_no}. {rule.title_zh}</h3>
                <p>{rule.explanation_zh}</p>
                <p className="st-rule-examples">{rule.examples.map((example) => <span key={example}>{example}</span>)}</p>
                {rule.pitfall_zh && <p className="st-pitfall">{rule.pitfall_zh}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

// ---------------------------------------------------------------- 骨架

const GROUP_FILTERS = [{ value: 0, label: '全部' }, ...[...repo.pointsByGroup].map(([no, points]) => ({ value: no, label: `${no} ${points[0].group_title_zh}` }))]

function SkeletonSection({ query }: { query: string }) {
  const [groupNo, setGroupNo] = useState(0)
  const pointMatches = (point: SkeletonPoint) =>
    matches(query, [point.pattern, point.plain_zh, point.contrast_explain_zh, ...point.contrast_pair, ...practiceSentences(point.id).flatMap((sentence) => [sentence.ja, sentence.zh])])
  const groups = [...repo.pointsByGroup]
    .filter(([no]) => groupNo === 0 || no === groupNo)
    .map(([no, points]) => ({ no, title: points[0].group_title_zh, points: points.filter(pointMatches) }))
    .filter((group) => group.points.length > 0)
  return (
    <>
      <Segmented variant="pills" label="骨架分组" items={GROUP_FILTERS} value={groupNo} onChange={setGroupNo} />
      {groups.length === 0 && <Empty />}
      {groups.map((group) => (
        <section key={group.no} className="st-lib-group">
          <h2>{group.no}<span>{group.title}</span></h2>
          <ul className="st-lib-list">
            {group.points.map((point) => (
              <li key={point.id}>
                <div className="st-lib-head"><Ja as="h3">{point.pattern}</Ja><ItemLevel id={point.id} /></div>
                <p>{point.plain_zh}</p>
                <p className="st-lib-contrast"><Ja serif>{point.contrast_pair[0]}</Ja><i>对比</i><Ja serif>{point.contrast_pair[1]}</Ja></p>
                <p className="st-fine">{point.contrast_explain_zh}</p>
                {point.kanji_trap_note_zh && <p className="st-pitfall">{point.kanji_trap_note_zh}</p>}
                <details>
                  <summary>看例句</summary>
                  {practiceSentences(point.id).map((sentence) => <p key={sentence.id} className="st-lib-example"><Ja serif>{sentence.ja}</Ja><span>{sentence.zh}</span></p>)}
                </details>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

// ---------------------------------------------------------------- 词表与素材

const PAGE_SIZE = 60
const TIER_FILTERS = TIERS.map((value) => ({ value, label: TIER_LABEL[value].titleZh, note: `${repo.vocabByTier.get(value)?.length ?? 0} 词` }))

/** 这一层里实际有的词类；只有一类时不用再筛。 */
function categoryFilters(tier: VocabTier): { value: VocabCategory | ''; label: string }[] {
  const present = CATEGORIES.filter((category) => repo.vocabByTier.get(tier)?.some((item) => item.category === category))
  return present.length < 2 ? [] : [{ value: '', label: '全部' }, ...present.map((value) => ({ value, label: CATEGORY_LABEL[value].titleZh }))]
}

function VocabSection({ query }: { query: string }) {
  const [tier, setTier] = useState<VocabTier>('core')
  const [category, setCategory] = useState<VocabCategory | ''>('')
  const { vocabTiers } = useDashboardStats()
  // 有搜索词时跨三层一起找：查词的人不知道它在哪一层。
  const isSearching = query !== ''
  const items = (isSearching ? repo.vocab.items : (repo.vocabByTier.get(tier) ?? [])).filter(
    (item) => (isSearching || category === '' || item.category === category) && matches(query, [item.surface, item.reading_kana, item.romaji, item.meaning_zh, item.clue_zh]),
  )
  const filters = categoryFilters(tier)
  return (
    <>
      {!isSearching && (
        <>
          <div className="st-tier" role="group" aria-label="词表分层">
            {TIER_FILTERS.map((item) => (
              <button key={item.value} type="button" aria-pressed={item.value === tier} onClick={() => { setTier(item.value); setCategory('') }}><b>{item.label}</b><small>{item.note}</small></button>
            ))}
          </div>
          <p className="st-tier-note">{TIER_LABEL[tier].noteZh}。</p>
          <MasteryCounts counts={vocabTiers[tier]} />
          {filters.length > 0 && <Segmented variant="pills" label="词的类型" items={filters} value={category} onChange={setCategory} />}
        </>
      )}
      <p className="st-map-note" role="status">{items.length.toLocaleString()} 词{isSearching && '，三层一起找的'}</p>
      {items.length === 0 ? <Empty /> : <VocabList key={`${tier}:${category}:${query}`} items={items} showTier={isSearching} />}
      <h2 className="st-section-title">想读更多：{repo.reading.sources.length} 个可以合法使用的日文素材</h2>
      <ul className="st-lib-list">
        {repo.reading.sources.map((source) => (
          <li key={source.id}>
            <h3><a href={source.url} target="_blank" rel="noreferrer" lang="ja">{source.name} <ExternalLink size={15} aria-hidden /></a></h3>
            <p className="st-kana-tags"><span>{GENRE_LABEL[source.genre]}</span><span>适合 L{source.recommended_level}</span>{source.commercial_ok && <span>可商用</span>}</p>
            <p className="st-fine">{source.license_condition}</p>
          </li>
        ))}
      </ul>
    </>
  )
}

function VocabList({ items, showTier }: { items: typeof repo.vocab.items; showTier: boolean }) {
  const [shown, setShown] = useState(PAGE_SIZE)
  return (
    <>
      <ul className="st-words">
        {items.slice(0, shown).map((item) => (
          <li key={item.id}>
            <div className="st-word-main">
              <p><Ja serif className="st-word-surface">{item.surface}</Ja><span>{item.reading_kana !== item.surface && <Ja>{item.reading_kana} · </Ja>}{item.romaji}</span></p>
              <p><b>{item.meaning_zh}</b>{item.clue_zh && <span className={item.category === 'kanji_false_friend' ? 'is-amber' : ''}>{item.clue_zh}</span>}</p>
              {showTier && <p className="st-word-tier">{TIER_LABEL[vocabTierOf(item)].titleZh}</p>}
              <p className="st-lib-example"><Ja serif>{item.example_ja}</Ja><span>{item.example_zh}</span></p>
            </div>
            <div className="st-word-side"><SpeakButton text={item.surface} /><ItemLevel id={item.id} /></div>
          </li>
        ))}
      </ul>
      {shown < items.length && <button type="button" className="st-btn is-plain" onClick={() => setShown(shown + PAGE_SIZE)}>再看 {Math.min(PAGE_SIZE, items.length - shown)} 个</button>}
    </>
  )
}
