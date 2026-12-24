import { Link } from 'react-router-dom'

import type { KanaScript } from '../../generated/content/types.ts'
import { useIgnition } from '../hooks/useIgnition.ts'
import { useStudyStore } from '../hooks/useStudyStore.ts'
import { litIds } from '../ui/kanaChart.ts'
import { KanaSheet } from './KanaSheet.tsx'

/** 学完一课或考过一站：当着面把新学会的字点亮。 */
export function LitSheet({ script }: { script: KanaScript }) {
  const progress = useStudyStore((state) => state.progress)
  const ignition = useIgnition(litIds(progress, script))
  return (
    <Link className="st-sheet-link is-reward" to="/study/kana" aria-label={`看五十音图，${script === 'hiragana' ? '平假名' : '片假名'}亮了 ${ignition.shown} 个，共 46 个`}>
      <KanaSheet script={script} ignition={ignition} />
    </Link>
  )
}
