import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import type { KanaItem, KanaScript } from '../../generated/content/types.ts'
import { Ja, Segmented } from '../components/common.tsx'
import { DetailDialog, KanaDetail } from '../components/KanaDetail.tsx'
import { StudyShell } from '../components/StudyShell.tsx'
import { isKanaLit } from '../engine/index.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { useStudyStore } from '../hooks/useStudyStore.ts'
import { KANA_CHART, lessonNoOf, litCount, type ChartCell } from '../ui/kanaChart.ts'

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
  const chart = KANA_CHART[script]
  return (
    <main className="st-page">
      <header className="st-sub-head">
        <Link to="/study" className="st-icon-btn" aria-label="回首页"><ArrowLeft size={22} aria-hidden /></Link>
        <h1>五十音图</h1>
      </header>
      <Segmented label="平假名或片假名" items={SCRIPTS.map((item) => ({ ...item, note: `亮了 ${item.value === 'hiragana' ? hiragana : litCount(progress, item.value)} / 46` }))} value={script} onChange={setScript} />
      <p className="st-fine st-chart-note">学一个亮一个。课里先教最常用的，不按这张表的顺序，全学完就全亮了。</p>
      <ChartGrid rows={chart.base} columns={5} label="46 个基础字" />
      {chart.more.map((section) => (
        <section key={section.title}>
          <h2 className="st-section-title">{section.title}</h2>
          <ChartGrid rows={section.rows} columns={section.columns} label={section.title} />
        </section>
      ))}
    </main>
  )
}

function ChartGrid({ rows, columns, label }: { rows: readonly ChartCell[][]; columns: number; label: string }) {
  return (
    <div className={`st-chart is-${columns}`} role="group" aria-label={label}>
      {rows.flatMap((row, index) => row.map((item, at) => (item ? <ChartTile key={item.id} item={item} /> : <span key={`${index}-${at}`} aria-hidden />)))}
    </div>
  )
}

function ChartTile({ item }: { item: KanaItem }) {
  const lit = useStudyStore((state) => isKanaLit(state.progress, item.id))
  const lessonNo = lessonNoOf(item)
  const sound = item.category === 'chouon' ? '拉长' : item.category === 'sokuon' ? '停一拍' : item.romaji
  return (
    <DetailDialog title={`${item.char} 的说明`} trigger={
      <button type="button" className={`st-chart-tile ${lit ? 'is-lit' : ''}`} aria-label={`${item.char}，${sound}，${lit ? '学过了' : '还没学'}`}>
        <Ja serif>{item.char}</Ja><small>{sound}</small>
      </button>
    }>
      <KanaDetail item={item}>
        {!lit && <p className="st-fine">{lessonNo === null ? '很少见，课里不专门教，遇到再来查。' : `还没学到：${item.script === 'hiragana' ? '平假名' : '片假名'}第 ${lessonNo} 课会教。`}</p>}
      </KanaDetail>
    </DetailDialog>
  )
}
