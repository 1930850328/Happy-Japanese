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

function Tok({ token, open, focused, onToggle }: { token: Token; open: boolean; focused: boolean; onToggle: () => void }) {
  const glossRef = useRef<HTMLSpanElement>(null)

  // 释义浮在词的正下方；贴近屏幕边缘时往里挪，保证不被裁掉。
  useLayoutEffect(() => {
    const gloss = glossRef.current
    if (!open || !gloss) return
    gloss.style.setProperty('--shift', '0px')
    const rect = gloss.getBoundingClientRect()
    const margin = 12
    const width = document.documentElement.clientWidth
    let shift = 0
    if (rect.left < margin) shift = margin - rect.left
    else if (rect.right > width - margin) shift = width - margin - rect.right
    gloss.style.setProperty('--shift', `${shift}px`)
  }, [open])

  return (
    <button type="button" className={s.tok} data-tok data-open={open || undefined} data-focus={focused || undefined} aria-expanded={open} onClick={onToggle}>
      {token.s}
      {open ? (
        <span ref={glossRef} className={s.gloss} data-gloss lang="zh-CN">
          <span className={s.glossText}>{token.gloss}</span>
          {token.romaji ? <span className={s.glossRomaji}>{token.romaji}</span> : null}
        </span>
      ) : null}
    </button>
  )
}
