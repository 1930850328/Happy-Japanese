import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import type { KanaItem, KanaScript } from '../../generated/content/types.ts'
import { Ja, Segmented } from '../components/common.tsx'
import { DetailDialog, KanaDetail } from '../components/KanaDetail.tsx'
import { NightSky, Roof } from '../components/KanaHouse.tsx'
import { StudyShell } from '../components/StudyShell.tsx'
import { isKanaLit } from '../engine/index.ts'
import { useIgnition, type Ignition } from '../hooks/useIgnition.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { useStudyStore } from '../hooks/useStudyStore.ts'
import { KANA_CHART, lessonNoOf, litCount, litIds, type ChartCell } from '../ui/kanaChart.ts'
import { LEVEL_LABEL } from '../ui/labels.ts'
import { lampOf } from '../ui/lamp.ts'

export function StudyKanaPage() {
  usePageTitle('五十音图')
  return <StudyShell tone="night"><KanaChart /></StudyShell>
}

const SCRIPTS: { value: KanaScript; label: string }[] = [{ value: 'hiragana', label: '平假名' }, { value: 'katakana', label: '片假名' }]

function KanaChart() {
  const progress = useStudyStore((state) => state.progress)
  const hiragana = litCount(progress, 'hiragana')
  // 平假名全亮了，就先给看片假名。
  const [script, setScript] = useState<KanaScript>(hiragana === 46 ? 'katakana' : 'hiragana')
  return (
    <main className="st-page st-night">
      <NightSky warmth={litCount(progress, script) / 46} />
      <header className="st-sub-head">
        <Link to="/study" className="st-icon-btn" aria-label="回首页"><ArrowLeft size={22} aria-hidden /></Link>
        <h1>五十音图</h1>
      </header>
      <Segmented label="平假名或片假名" items={SCRIPTS.map((item) => ({ ...item, note: `亮了 ${item.value === 'hiragana' ? hiragana : litCount(progress, item.value)} / 46` }))} value={script} onChange={setScript} />
      <Tower key={script} script={script} />
    </main>
  )
}

const NO_IGNITION: Pick<Ignition, 'delayOf'> = { delayOf: () => undefined }
const GLOWS = [['1', LEVEL_LABEL.seen_today], ['2', LEVEL_LABEL.next_day], ['3', LEVEL_LABEL.solid]] as const

/** 11 层的五十音旅馆：一行一层，整层都亮了，檐下的灯笼也亮。 */
function Tower({ script }: { script: KanaScript }) {
  const progress = useStudyStore((state) => state.progress)
  const ignition = useIgnition(litIds(progress, script))
  const chart = KANA_CHART[script]
  return (
    <>
      <div className="st-tower">
        <Roof />
        <div className="st-tower-body">
          <span className="st-floors" aria-hidden>
            {chart.base.map((row, index) => <i key={index} className={`st-lantern ${row.every((item) => !item || isKanaLit(progress, item.id)) ? 'is-on' : ''}`} />)}
          </span>
          <ChartGrid rows={chart.base} columns={5} label="46 个基础字" ignition={ignition} />
        </div>
      </div>
      <p className="st-glows"><span className="st-sr">灯的亮度：</span>{GLOWS.map(([glow, label]) => <span key={glow}><i className={`is-glow-${glow}`} aria-hidden />{label}</span>)}</p>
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
  const lamp = lampOf(progress, item.id, ignition)
  const lit = lamp.className !== ''
  const lessonNo = lessonNoOf(item)
  const sound = item.category === 'chouon' ? '拉长' : item.category === 'sokuon' ? '停一拍' : item.romaji
  return (
    <DetailDialog title={`${item.char} 的说明`} trigger={
      <button type="button" className={`st-chart-tile ${lamp.className}`} style={lamp.style} aria-label={`${item.char}，${sound}，${lit ? '学过了' : '还没学'}`}>
        <Ja serif>{item.char}</Ja><small>{sound}</small>
      </button>
    }>
      <KanaDetail item={item} lit={lit}>
        {!lit && <p className="st-fine">{lessonNo === null ? '很少见，课里不专门教，遇到再来查。' : `还没学到：${item.script === 'hiragana' ? '平假名' : '片假名'}第 ${lessonNo} 课会教。`}</p>}
      </KanaDetail>
    </DetailDialog>
  )
}
