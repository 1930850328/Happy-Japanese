import { useLayoutEffect, useRef, useState } from 'react'

import { parseJa } from '../../data/read-course'
import type { Token } from '../../data/read-course'
import s from './read.module.css'
import { recordTap } from './store'

const OPENERS = /^[「『（(]+$/
const CLOSERS = /^[。、，．！？!?…」』）)・：:\s]+$/

type JaLineProps = {
  /** 分词写法的日文。 */
  ja: string
  /** 需要划线强调的条目（今日新知卡片里用）。 */
  focus?: string
  /** 点词是否记入个人补漏。 */
  track?: boolean
  size?: 'body' | 'big' | 'small'
  className?: string
}

/**
 * 一行可点的日文。
 * 轻点任何一个词：释义和罗马字在原位、行与行之间浮出来，不弹窗、不遮正文。
 */
export function JaLine({ ja, focus, track = true, size = 'body', className }: JaLineProps) {
  const tokens = parseJa(ja)
  const [open, setOpen] = useState<number | null>(null)

  const toggle = (index: number, token: Token) => {
    if (open === index) {
      setOpen(null)
      return
    }
    setOpen(index)
    if (track) recordTap(token.items)
  }

  // 句读不能单独掉到下一行：收尾的标点跟着前一个词走，开头的引号跟着后一个词走。
  const groups: { head: string; index: number | null; tail: string }[] = []
  let pendingHead = ''
  tokens.forEach((token, index) => {
    if (!token.plain) {
      groups.push({ head: pendingHead, index, tail: '' })
      pendingHead = ''
    } else if (OPENERS.test(token.s)) {
      pendingHead += token.s
    } else if (CLOSERS.test(token.s) && groups.length && !pendingHead) {
      groups[groups.length - 1].tail += token.s
    } else {
      groups.push({ head: pendingHead + token.s, index: null, tail: '' })
      pendingHead = ''
    }
  })
  if (pendingHead) groups.push({ head: pendingHead, index: null, tail: '' })

  return (
    <span lang="ja" data-ja className={[s.ja, s[`ja_${size}`], className].filter(Boolean).join(' ')}>
      {groups.map((group, key) => {
        const token = group.index === null ? null : tokens[group.index]
        const index = group.index
        return (
          <span key={key} className={s.nobr}>
            {group.head ? <span className={s.plainTok}>{group.head}</span> : null}
            {token && index !== null ? (
              <Tok token={token} open={open === index} focused={Boolean(focus && token.items.includes(focus))} onToggle={() => toggle(index, token)} />
            ) : null}
            {group.tail ? <span className={s.plainTok}>{group.tail}</span> : null}
          </span>
        )
      })}
    </span>
  )
}

/** 胶囊离屏幕边缘、离所在小框边线至少留这么多。 */
const EDGE = 12
const FRAME_PAD = 8

function Tok({ token, open, focused, onToggle }: { token: Token; open: boolean; focused: boolean; onToggle: () => void }) {
  const glossRef = useRef<HTMLSpanElement>(null)

  // 释义胶囊默认落在词的正下方。
  // 词在门牌、气泡这类小框里：胶囊放得下就留在框内，不压边线；放不下就整体浮在上层，只保证不出屏幕。
  useLayoutEffect(() => {
    const gloss = glossRef.current
    if (!open || !gloss) return
    gloss.style.setProperty('--shift', '0px')
    const rect = gloss.getBoundingClientRect()
    let min = EDGE
    let max = document.documentElement.clientWidth - EDGE
    const frame = gloss.closest('[data-gloss-frame]')?.getBoundingClientRect()
    if (frame && rect.width <= frame.width - FRAME_PAD * 2) {
      min = Math.max(min, frame.left + FRAME_PAD)
      max = Math.min(max, frame.right - FRAME_PAD)
    }
    let shift = 0
    if (rect.left < min) shift = min - rect.left
    else if (rect.right > max) shift = max - rect.right
    gloss.style.setProperty('--shift', `${Math.round(shift)}px`)
  }, [open])

  return (
    <button type="button" className={s.tok} data-tok data-open={open || undefined} data-focus={focused || undefined} aria-expanded={open} onClick={onToggle}>
      <span className={s.tokText} data-tok-text>
        {token.s}
      </span>
      {open ? (
        <span ref={glossRef} className={s.gloss} data-gloss lang="zh-CN">
          <span className={s.glossText}>{token.gloss}</span>
          {token.romaji ? <span className={s.glossRomaji}>{token.romaji}</span> : null}
        </span>
      ) : null}
    </button>
  )
}
