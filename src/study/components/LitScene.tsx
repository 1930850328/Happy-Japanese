import { Link } from 'react-router-dom'

import type { KanaScript } from '../../generated/content/types.ts'
import { useIgnition } from '../hooks/useIgnition.ts'
import { useStudyStore } from '../hooks/useStudyStore.ts'
import { litIds } from '../ui/kanaChart.ts'
import { KanaHouse, NightSky } from './KanaHouse.tsx'

/** 学完一课或考过一站：当着面把新学会的灯点亮。 */
export function LitScene({ script }: { script: KanaScript }) {
  const progress = useStudyStore((state) => state.progress)
  const ignition = useIgnition(litIds(progress, script))
  return (
    <Link className="st-scene is-reward" to="/study/kana" aria-label={`看五十音图，${script === 'hiragana' ? '平假名' : '片假名'}亮了 ${ignition.shown} 个，共 46 个`}>
      <NightSky warmth={ignition.shown / 46} />
      <span className="st-scene-count"><small>{script === 'hiragana' ? '平假名' : '片假名'} </small><b key={ignition.shown}>{ignition.shown}</b><small> / 46</small></span>
      <KanaHouse script={script} ignition={ignition} />
    </Link>
  )
}
