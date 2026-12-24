import { useStudyStore } from '../hooks/useStudyStore.ts'
import { isKanaLit } from '../engine/index.ts'
import { KANA_CHART } from '../ui/kanaChart.ts'
import type { KanaScript } from '../../generated/content/types.ts'

/** 首页上的小五十音图：横排 11 行、竖排 5 段，亮了的上色。只是缩略图，点进去看大图。 */
export function KanaMap({ script }: { script: KanaScript }) {
  const progress = useStudyStore((state) => state.progress)
  return (
    <span className="st-map" aria-hidden>
      {KANA_CHART[script].base.map((row, index) => (
        <span key={index}>
          {row.map((item, at) => <i key={at} lang="ja" className={!item ? 'is-blank' : isKanaLit(progress, item.id) ? 'is-lit' : ''}>{item?.char}</i>)}
        </span>
      ))}
    </span>
  )
}
