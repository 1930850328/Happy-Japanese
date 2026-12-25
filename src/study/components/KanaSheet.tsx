import type { KanaScript } from '../../generated/content/types.ts'
import type { Ignition } from '../hooks/useIgnition.ts'
import { useStudyStore } from '../hooks/useStudyStore.ts'
import { glowOf } from '../ui/glow.ts'
import { KANA_CHART } from '../ui/kanaChart.ts'

/** 数字一路直接跳，落定时才轻轻显现一下。一张纸上的 46 个字：没学的是淡墨，学会的是实墨、背后透光。只有字，没有格子。 */
export function KanaSheet({ script, ignition, nextIds = [] }: { script: KanaScript; ignition: Ignition; nextIds?: readonly string[] }) {
  const progress = useStudyStore((state) => state.progress)
  return (
    <>
      <span className="st-count">
        <span className="st-sr">五十音图，</span><small className="st-count-script">{script === 'hiragana' ? '平假名' : '片假名'}</small><span className="st-sr">亮了 </span><b className={ignition.settled ? 'is-settled' : ''}>{ignition.shown}</b><small> / 46</small>
      </span>
      <span className="st-map" aria-hidden>
        {KANA_CHART[script].base.map((row, index) => (
          <span key={index}>
            {row.map((item, at) => {
              if (!item) return <i key={at} />
              const { className, style } = glowOf(progress, item.id, ignition)
              return <i key={item.id} lang="ja" className={className || (nextIds.includes(item.id) ? 'is-next' : '')} style={style}>{item.char}</i>
            })}
          </span>
        ))}
      </span>
    </>
  )
}
