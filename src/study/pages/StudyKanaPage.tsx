import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'

import type { KanaItem, KanaScript } from '../../generated/content/types.ts'
import { Ja, Segmented } from '../components/common.tsx'
import { DetailDialog, KanaDetail } from '../components/KanaDetail.tsx'
import { Link } from '../components/Link.tsx'
import { StudyShell } from '../components/StudyShell.tsx'
import { useIgnition, type Ignition } from '../hooks/useIgnition.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { useStudyStore } from '../hooks/useStudyStore.ts'
import { glowOf } from '../ui/glow.ts'
import { KANA_CHART, lessonNoOf, litCount, litIds, type ChartCell } from '../ui/kanaChart.ts'
import { LEVEL_LABEL } from '../ui/labels.ts'

export function StudyKanaPage() {
  usePageTitle('五十音图')
  return <StudyShell><KanaChart /></StudyShell>
}

const SCRIPTS: { value: KanaScript; label: string }[] = [{ value: 'hiragana', label: '平假名' }, { value: 'katakana', label: '片假名' }]

function KanaChart() {
  const progress = useStudyStore((state) => state.progress)
  const hiragana = litCount(progress, 'hiragana')
  // 平假名全亮了，就先给看片假名。
  const [script, setScript] = useState<KanaScript>(hiragana === 46 ? 'katakana' : 'hiragana')
  return (
    <main className="st-page">
      <header className="st-sub-head">
        <Link to="/study" className="st-icon-btn" aria-label="回首页"><ArrowLeft size={22} aria-hidden /></Link>
        <h1>五十音图</h1>
      </header>
      <Segmented label="平假名或片假名" items={SCRIPTS.map((item) => ({ ...item, note: `亮了 ${item.value === 'hiragana' ? hiragana : litCount(progress, item.value)} / 46` }))} value={script} onChange={setScript} />
      <Sheet key={script} script={script} />
    </main>
  )
}

const NO_IGNITION: Pick<Ignition, 'delayOf'> = { delayOf: () => undefined }
const GLOWS = [['1', LEVEL_LABEL.seen_today], ['2', LEVEL_LABEL.next_day], ['3', LEVEL_LABEL.solid]] as const

/** 整张五十音图；新学会的字在这里也会当面亮一次。 */
function Sheet({ script }: { script: KanaScript }) {
  const progress = useStudyStore((state) => state.progress)
  const ignition = useIgnition(litIds(progress, script))
  const chart = KANA_CHART[script]
  return (
    <>
      <ChartGrid rows={chart.base} columns={5} label="46 个基础字" ignition={ignition} />
      <p className="st-glows"><span className="st-sr">亮度：</span>{GLOWS.map(([glow, label]) => <span key={glow}><i className={`st-glyph is-lit is-glow-${glow}`} lang="ja" aria-hidden>あ</i>{label}</span>)}</p>
      {chart.more.map((section) => (
        <section key={section.title}>
          <h2 className="st-section-title">{section.title}</h2>
          <ChartGrid rows={section.rows} columns={section.columns} label={section.title} ignition={NO_IGNITION} />
        </section>
      ))}
    </>
  )
}

function ChartGrid({ rows, columns, label, ignition }: { rows: readonly ChartCell[][]; columns: number; label: string; ignition: Pick<Ignition, 'delayOf'> }) {
  return (
    <div className={`st-chart is-${columns}`} role="group" aria-label={label}>
      {rows.flatMap((row, index) => row.map((item, at) => (item ? <ChartTile key={item.id} item={item} ignition={ignition} /> : <span key={`${index}-${at}`} aria-hidden />)))}
    </div>
  )
}

function ChartTile({ item, ignition }: { item: KanaItem; ignition: Pick<Ignition, 'delayOf'> }) {
  const progress = useStudyStore((state) => state.progress)
  const glow = glowOf(progress, item.id, ignition)
  const lit = glow.className !== ''
  const lessonNo = lessonNoOf(item)
  const sound = item.category === 'chouon' ? '拉长' : item.category === 'sokuon' ? '停一拍' : item.romaji
  return (
    <DetailDialog title={`${item.char} 的说明`} trigger={
      <button type="button" className={`st-chart-tile ${glow.className}`} style={glow.style} aria-label={`${item.char}，${sound}，${lit ? '学过了' : '还没学'}`}>
        <Ja serif>{item.char}</Ja><small>{sound}</small>
      </button>
    }>
      <KanaDetail item={item} lit={lit}>
        {!lit && <p className="st-fine">{lessonNo === null ? '很少见，课里不专门教，遇到再来查。' : `还没学到：${item.script === 'hiragana' ? '平假名' : '片假名'}第 ${lessonNo} 课会教。`}</p>}
      </KanaDetail>
    </DetailDialog>
  )
}
