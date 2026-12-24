import type { CSSProperties } from 'react'

import type { KanaScript } from '../../generated/content/types.ts'
import type { Ignition } from '../hooks/useIgnition.ts'
import { useStudyStore } from '../hooks/useStudyStore.ts'
import { KANA_CHART } from '../ui/kanaChart.ts'
import { lampOf } from '../ui/lamp.ts'

/** 屋顶拉伸到房子的宽度，两层翘檐。 */
export function Roof() {
  return (
    <svg className="st-roof" viewBox="0 0 360 64" preserveAspectRatio="none" aria-hidden>
      <path className="st-roof-back" d="M112 26 C126 22 136 14 142 4 L218 4 C224 14 234 22 248 26 Z" />
      <path className="st-roof-front" d="M0 56 C34 53 62 40 82 20 L278 20 C298 40 326 53 360 56 L354 64 L6 64 Z" />
      <path className="st-roof-ribs" d="M118 22 L98 60 M150 22 L140 60 M180 22 L180 60 M210 22 L220 60 M242 22 L262 60 M88 26 L56 60 M272 26 L304 60" />
      <path className="st-roof-ridge" d="M76 21 L284 21 M138 4 L222 4" />
      <path className="st-roof-eave" d="M3 57 C36 54 44 52 60 45 M357 57 C324 54 316 52 300 45 M6 63 L354 63" />
    </svg>
  )
}

/** 夜空、月亮和远山；warmth 0–1，亮的灯越多，四周越暖。 */
export function NightSky({ warmth }: { warmth: number }) {
  return (
    <span className="st-sky" style={{ '--warmth': warmth } as CSSProperties} aria-hidden>
      <i className="st-stars" /><i className="st-stars is-late" /><i className="st-moon" />
      <svg className="st-hills" viewBox="0 0 400 90" preserveAspectRatio="none"><path d="M0 62 C40 30 74 24 112 46 C150 66 176 20 226 18 C276 16 300 58 334 44 C362 32 384 36 400 46 L400 90 L0 90 Z" /><path d="M0 78 C60 56 120 62 190 72 C260 82 330 58 400 70 L400 90 L0 90 Z" /></svg>
      <i className="st-haze" />
    </span>
  )
}

/** 五十音旅馆：46 个字就是 46 扇窗，学会一个亮一盏。外层要给定高度，房子自己缩放到装得下。 */
export function KanaHouse({ script, ignition, nextIds = [] }: { script: KanaScript; ignition: Ignition; nextIds?: readonly string[] }) {
  const progress = useStudyStore((state) => state.progress)
  return (
    <span className="st-house-box" aria-hidden>
      <span className={`st-house ${ignition.shown > 0 ? 'is-open' : ''}`}>
        <Roof />
        <i className="st-lantern" /><i className="st-lantern is-right" />
        <span className="st-map">
          {KANA_CHART[script].base.map((row, index) => (
            <span key={index}>
              {row.map((item, at) => {
                if (!item) return <i key={at} className="is-blank" />
                const lamp = lampOf(progress, item.id, ignition)
                return <i key={item.id} lang="ja" className={lamp.className || (nextIds.includes(item.id) ? 'is-next' : '')} style={lamp.style}>{item.char}</i>
              })}
            </span>
          ))}
        </span>
        <span className="st-porch" />
      </span>
    </span>
  )
}
