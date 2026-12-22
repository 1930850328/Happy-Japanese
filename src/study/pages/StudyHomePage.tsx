import { ArrowRight, ChevronDown, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import type { KanaScript } from '../../generated/content/types.ts'
import { Ja, ProgressLine, Segmented } from '../components/common.tsx'
import { StudyShell } from '../components/StudyShell.tsx'
import { contentRepo as repo, PRESETS, type DashboardStats, type UnitStats } from '../engine/index.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { planSession, useDashboardStats, useStudyStore } from '../hooks/useStudyStore.ts'
import { CATEGORIES, CATEGORY_LABEL, KANA_DRILLS, presetShortName, READING_LEVELS } from '../ui/labels.ts'
import { sessionUrl } from '../ui/sessionParams.ts'

const TABS = ['kana', 'skeleton', 'vocab', 'reading'] as const
type Tab = (typeof TABS)[number]
const TAB_ITEMS: { value: Tab; label: string; note: string }[] = [
  { value: 'kana', label: '假名', note: `${repo.kana.groups.length} 组` },
  { value: 'skeleton', label: '骨架', note: `${repo.pointsByGroup.size} 组` },
  { value: 'vocab', label: '词表', note: `${repo.vocabByBatch.size} 批` },
  { value: 'reading', label: '真文', note: `${repo.passagesByLevel.size} 级` },
]

const COVERAGE_GOAL = 96
const CORE_GOAL = 89

const steadyOf = (counts: { familiar: number; mastered: number }) => counts.familiar + counts.mastered

export function StudyHomePage() {
  usePageTitle('学习')
  return <StudyShell><Home /></StudyShell>
}

function Home() {
  const stats = useDashboardStats()
  const [query, setQuery] = useSearchParams()
  const tab = TABS.find((item) => item === query.get('tab')) ?? 'kana'
  return (
    <main className="st-page">
      <header className="st-top">
        <h1>日语只读课 <span>· 新版</span></h1>
        <PresetSwitch />
      </header>
      <Hero stats={stats} />
      <section className="st-map" aria-label="自由探索">
        <h2 className="st-section-title">想学哪块点哪块</h2>
        <Segmented label="学习模块" items={TAB_ITEMS} value={tab} onChange={(next) => setQuery({ tab: next }, { replace: true, preventScrollReset: true })} />
        {tab === 'kana' && <KanaMap units={stats.kanaGroups} />}
        {tab === 'skeleton' && <SkeletonMap units={stats.skeletonGroups} />}
        {tab === 'vocab' && <VocabMap units={stats.vocabBatches} />}
        {tab === 'reading' && <ReadingMap units={stats.readingLevels} />}
      </section>
    </main>
  )
}

function PresetSwitch() {
  const active = useStudyStore((state) => state.progress.activePresetId)
  const setPreset = useStudyStore((state) => state.setPreset)
  return <Segmented variant="pills" label="课程设计方案" value={active} onChange={setPreset} items={PRESETS.map((preset) => ({ value: preset.id, label: presetShortName(preset.nameZh) }))} />
}

function Hero({ stats }: { stats: DashboardStats }) {
  const progress = useStudyStore((state) => state.progress)
  const [now] = useState(() => Date.now())
  const plan = useMemo(() => planSession({ mode: 'recommended', now }, progress), [now, progress])
  const preset = PRESETS.find((item) => item.id === progress.activePresetId) ?? PRESETS[0]

  // 同一题型合并成「题型 ×n」，保持出现顺序。
  const steps = new Map<string, number>()
  for (const exercise of plan.exercises) steps.set(exercise.labelZh, (steps.get(exercise.labelZh) ?? 0) + 1)

  const { kana, reading } = stats.modules
  const milestones = [
    { title: '假名脱盲', note: `${steadyOf(kana)} / ${kana.total} 个认熟`, done: stats.milestones.some((item) => item.id === 'katakana' && item.reached) },
    { title: `骨架 + 核心词冲 ${CORE_GOAL}%`, note: `现在约 ${Math.round(stats.coveragePercent)}%`, done: stats.coveragePercent >= CORE_GOAL },
    { title: '真文独立阅读', note: `${steadyOf(reading)} / ${reading.total} 篇读懂`, done: stats.milestones.some((item) => item.id === 'raw' && item.reached) },
  ]
  const current = milestones.findIndex((item) => !item.done)
  return (
    <section className="st-hero">
      <div className="st-coverage">
        <p>日常日文，你大约看得懂</p>
        <strong>{Math.round(stats.coveragePercent)}<small>%</small></strong>
        <div className="st-coverage-bar" role="img" aria-label={`估算覆盖率 ${Math.round(stats.coveragePercent)}%，学完约 ${COVERAGE_GOAL}%`}>
          <span style={{ width: `${stats.coveragePercent}%` }} />
          <i style={{ left: `${COVERAGE_GOAL}%` }} />
        </div>
        <p className="st-coverage-note">
          <span>{stats.coveragePercent <= 31 ? '汉字已经帮你看懂这些' : '估算值，随学习更新'}</span>
          <span>学完约 {COVERAGE_GOAL}%</span>
        </p>
      </div>
      <ol className="st-milestones">
        {milestones.map((item, index) => (
          <li key={item.title} className={item.done ? 'is-done' : index === current ? 'is-now' : ''}>
            <b>{item.title}</b><span>{item.note}</span>
          </li>
        ))}
      </ol>
      <div className="st-hero-actions">
        <Link className="st-btn is-primary" to={sessionUrl('recommended')}>开始今天这一节 <ArrowRight size={20} aria-hidden /></Link>
        <Link className="st-btn is-plain" to={sessionUrl('mixed_showcase')}><Sparkles size={18} aria-hidden /> 3 分钟全景体验</Link>
      </div>
      <div className="st-preview" aria-live="polite">
        <p><b>这一节 {plan.exercises.length} 题</b>{preset.descriptionZh}</p>
        <ul key={preset.id}>{[...steps].map(([label, count]) => <li key={label}>{label}{count > 1 && <small>×{count}</small>}</li>)}</ul>
      </div>
    </section>
  )
}

/** 一行一个单元：整行直接开练。 */
function UnitRow({ unit, to, glyph, title, note, extra }: { unit: UnitStats; to: string; glyph: string; title: string; note: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <li className={`st-unit ${unit.status === 'done' ? 'is-done' : ''}`}>
      <div className="st-unit-row">
        <Link to={to} className="st-unit-main">
          <Ja serif className="st-unit-glyph">{glyph}</Ja>
          <span className="st-unit-text">
            <b>{title}</b>
            <span>{note}</span>
            <ProgressLine counts={unit} label={title} />
          </span>
          {!extra && <ArrowRight size={18} aria-hidden />}
        </Link>
        {extra}
      </div>
    </li>
  )
}

const SCRIPT_ITEMS: { value: KanaScript; label: string }[] = [
  { value: 'hiragana', label: '平假名 11 组' },
  { value: 'katakana', label: '片假名 11 组' },
]

function KanaMap({ units }: { units: UnitStats[] }) {
  const unlocked = useStudyStore((state) => state.progress.unlockedKanaGroupOrder)
  const [script, setScript] = useState<KanaScript>(unlocked > 11 ? 'katakana' : 'hiragana')
  const [open, setOpen] = useState<string | null>(null)
  return (
    <>
      <Segmented variant="pills" label="平假名或片假名" items={SCRIPT_ITEMS} value={script} onChange={setScript} />
      <ul className="st-units">
        {repo.kana.groups.filter((group) => group.script === script).map((group) => {
          const unit = units.find((item) => item.id === group.id)
          if (!unit) return null
          const isOpen = open === group.id
          const [, subtitle = group.title_zh] = group.title_zh.split('：')
          const words = (repo.wordsByGroup.get(group.id) ?? []).slice(0, 3)
          return (
            <li key={group.id} className={`st-unit ${unit.status === 'done' ? 'is-done' : ''}`}>
              <div className="st-unit-row">
                <Link to={sessionUrl('kana_group', { groupId: group.id })} className="st-unit-main is-kana">
                  <span className="st-unit-text">
                    <Ja serif className="st-unit-kana">{(group.base_chars.length > 0 ? group.base_chars : group.unlock_variants.slice(0, 6)).join(' ')}</Ja>
                    <span>{subtitle}{group.order_no === unlocked && <em>正在学</em>}</span>
                    <ProgressLine counts={unit} label={group.title_zh} />
                  </span>
                </Link>
                <button type="button" className="st-unit-toggle" aria-expanded={isOpen} aria-label={`${subtitle}：指定题型单练`} onClick={() => setOpen(isOpen ? null : group.id)}>
                  <span>单练</span><ChevronDown size={18} aria-hidden />
                </button>
              </div>
              {isOpen && (
                <div className="st-drills">
                  <p>例词：{words.map((word) => <span key={word.id}><Ja serif>{word.surface}</Ja> {word.meaning_zh}</span>)}</p>
                  <div>{KANA_DRILLS.map((drill) => <Link key={drill.kind} to={sessionUrl('kana_group', { groupId: group.id, kind: drill.kind })}>{drill.labelZh}</Link>)}</div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

function SkeletonMap({ units }: { units: UnitStats[] }) {
  return (
    <>
      <p className="st-map-note">{repo.skeleton.points.length} 个点，{repo.skeleton.sentences.length} 句例句。看清谁做的、做没做、是不是。</p>
      <ul className="st-units">
        {[...repo.pointsByGroup].map(([groupNo, points]) => {
          const unit = units.find((item) => item.id === String(groupNo))
          const traps = points.flatMap((point) => repo.sentencesByPoint.get(point.id) ?? []).filter((sentence) => sentence.kanji_only_trap_zh !== '').length
          return unit && (
            <UnitRow key={groupNo} unit={unit} to={sessionUrl('skeleton_group', { groupNo })} glyph={String(groupNo)} title={points[0].group_title_zh}
              note={<>{points.length} 个点{traps > 0 && <em className="is-amber">{traps} 句汉字错觉</em>}</>} />
          )
        })}
      </ul>
    </>
  )
}

function VocabMap({ units }: { units: UnitStats[] }) {
  return (
    <>
      <div className="st-tiles">
        {CATEGORIES.map((category) => (
          <Link key={category} to={sessionUrl('vocab_batch', { category })}>
            <Ja serif>{CATEGORY_LABEL[category].sample}</Ja>
            <b>{CATEGORY_LABEL[category].titleZh}</b>
            <span>{CATEGORY_LABEL[category].noteZh}</span>
            <small>{repo.vocabByCategory.get(category)?.length ?? 0} 词</small>
          </Link>
        ))}
      </div>
      <p className="st-map-note">共 {repo.vocab.items.length.toLocaleString()} 词，越靠前越常用。</p>
      <ul className="st-units">
        {[...repo.vocabByBatch].map(([batchNo, items]) => {
          const unit = units.find((item) => item.id === String(batchNo))
          return unit && (
            <UnitRow key={batchNo} unit={unit} to={sessionUrl('vocab_batch', { batchNo })} glyph={String(batchNo)} title={`第 ${batchNo} 批 · ${items.length} 词`}
              note={<Ja>{items.slice(0, 4).map((item) => item.surface).join('、')}</Ja>} />
          )
        })}
      </ul>
    </>
  )
}

function ReadingMap({ units }: { units: UnitStats[] }) {
  return (
    <ul className="st-units">
      {READING_LEVELS.map(({ level, titleZh, noteZh }) => {
        const unit = units.find((item) => item.id === String(level))
        return unit && (
          <UnitRow key={level} unit={unit} to={sessionUrl('reading_level', { level })} glyph={`L${level}`} title={titleZh} note={`${unit.total} 篇 · ${noteZh}`}
            extra={<Link className="st-unit-toggle" to={`/study/reader?level=${level}`}><span>选篇读</span></Link>} />
        )
      })}
    </ul>
  )
}
