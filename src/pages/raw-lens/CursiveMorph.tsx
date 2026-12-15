import { useId, useState } from 'react'

import s from './lens.module.css'

type CursiveMorphProps = {
  /** 草书的来历汉字，例如 乃。 */
  from: string
  /** 演变出的假名，例如 の。 */
  to: string
  /** 演变之外补上的尾巴，例如 ない 的「い」。 */
  suffix?: string
}

/**
 * 0.5 秒的汉字草书演变：汉字的墨迹化开、收拢成假名。
 * 用一枚 SVG 阈值滤镜把两团模糊的墨融在一起，动画结束后撤掉滤镜保证字形锐利。
 */
export function CursiveMorph({ from, to, suffix }: CursiveMorphProps) {
  const filterId = `ink${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const [settled, setSettled] = useState(false)

  return (
    <span className={s.morph} role="img" aria-label={`${from} 的草书演变成 ${to}${suffix ?? ''}`}>
      <svg className={s.morphDefs} width="0" height="0" aria-hidden="true" focusable="false">
        <defs>
          <filter id={filterId}>
            <feGaussianBlur in="SourceGraphic" stdDeviation="1.6" result="blur" />
            <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8" />
          </filter>
        </defs>
      </svg>
      <span className={s.morphInk} style={settled ? undefined : { filter: `url(#${filterId})` }} aria-hidden="true">
        <span className={s.morphFrom}>{from}</span>
        <span className={s.morphTo} onAnimationEnd={() => setSettled(true)}>
          {to}
        </span>
      </span>
      {suffix ? (
        <span className={s.morphSuffix} aria-hidden="true">
          {suffix}
        </span>
      ) : null}
    </span>
  )
}
