import { createContext } from 'react'

import { prefersReducedMotion } from './feel.ts'

const TIMING = { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
/** 会跟着动的：正文里的每一块、卡片里的每一行、每个选项。父在前、子在后。 */
const PIECES = '.st-body > *, .st-body > :is(.st-paper, .st-trial) > *, .st-choice'
/** 这几种答完会变矮，连高度一起过渡。 */
const RESIZED = '.st-paper, .st-trial, .st-choice'

/** 底栏升起时，正文用同一条曲线让开，不再一下跳到新位置。 */
export interface Lift {
  attach(stage: HTMLElement | null): void
  /** 作答的那一刻调用：记下各块现在在哪。 */
  capture(): void
  /** 底栏出现后调用：从刚才的位置平稳推到新位置。没有记过位置就什么都不做。 */
  play(): void
}

export function createLift(): Lift {
  let stage: HTMLElement | null = null
  let before: { dock: number; boxes: Map<Element, DOMRect> } | null = null
  const dockHeight = () => stage?.querySelector<HTMLElement>('.st-dock')?.offsetHeight ?? 0
  return {
    attach: (element) => { stage = element },
    capture: () => {
      // 考试不揭晓，也就不做任何过场。
      if (!stage || stage.closest('.is-exam') || prefersReducedMotion()) return
      before = { dock: dockHeight(), boxes: new Map([...stage.querySelectorAll(PIECES)].map((piece) => [piece, piece.getBoundingClientRect()])) }
    },
    play: () => {
      const from = before
      before = null
      const body = stage?.querySelector<HTMLElement>('.st-body')
      const dock = stage?.querySelector<HTMLElement>('.st-dock')
      if (!from || !stage || !body || !dock) return
      const rise = dockHeight() - from.dock
      if (rise > 0) {
        dock.animate({ translate: [`0 ${rise}px`, '0 0'] }, TIMING)
        // 底栏还没升到的地方先归正文，免得选项被提前裁掉。
        const room = { marginBottom: `${-rise}px`, paddingBottom: `${parseFloat(getComputedStyle(body).paddingBottom) + rise}px` }
        body.animate([room, room], TIMING)
      }
      const pieces = [...stage.querySelectorAll<HTMLElement>(PIECES)]
      /** 每块最终多高；动画开始后再量就是中途的值了。 */
      const heights = new Map(pieces.map((piece) => [piece as Element, piece.offsetHeight]))
      // 变矮的卡片：高度慢慢收，差额用负外边距抵掉，下面的内容不受牵连。
      const resized = pieces.flatMap((piece) => {
        const old = piece.matches(RESIZED) ? from.boxes.get(piece) : undefined
        const height = heights.get(piece) ?? 0
        return old && Math.abs(old.height - height) > 1 ? [{ piece, old: old.height, height }] : []
      })
      for (const { piece, old, height } of resized)
        piece.animate({ height: [`${old}px`, `${height}px`], marginBottom: [`${height - old}px`, '0px'], minHeight: ['0px', '0px'], flexGrow: [0, 0] }, TIMING)
      const offsets = new Map<Element, number>()
      /** 新冒出来的内容跟着前面那一块走；前面那块还没收矮时，再往下让一让，不压住它。 */
      const follow = (previous: Element | null) => {
        const shrink = previous ? (from.boxes.get(previous)?.height ?? 0) - (heights.get(previous) ?? 0) : 0
        return previous ? (offsets.get(previous) ?? 0) + Math.max(0, shrink) : 0
      }
      for (const piece of pieces) {
        const old = from.boxes.get(piece)
        const offset = old ? old.top - piece.getBoundingClientRect().top : follow(piece.previousElementSibling)
        offsets.set(piece, offset)
        if (Math.abs(offset) > 0.5) piece.animate({ translate: [`0 ${offset}px`, '0 0'] }, TIMING)
      }
    },
  }
}

export const LiftContext = createContext<Lift | null>(null)
