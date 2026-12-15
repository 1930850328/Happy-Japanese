import { useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'

import { brickGloss, composeTail, stemLabel } from './lens-utils'
import type { KnownView } from './store'
import type { LensSentence, LensToken } from './types'
import s from './lens.module.css'

export type LensLineProps = {
  sentence: LensSentence
  view: KnownView
  /** 当前原位展开的 token。 */
  open?: number | null
  /** 已折起的定语块下标。 */
  folded?: ReadonlySet<number>
  /** X 光 / 揭晓答案时只点亮这些 token，其余压暗。 */
  focus?: ReadonlySet<number> | null
  /** 「指给我看」进行中：尾巴的每一片都能单独点，不出解释。 */
  probing?: boolean
  size?: 'stage' | 'list' | 'mini'
  onToken?: (index: number, piece?: number) => void
  onFold?: (modifier: number) => void
}

function underline(view: KnownView, key: string | undefined): string | undefined {
  if (!key) return undefined
  const level = view.level(key)
  return level >= 3 ? undefined : String(level)
}

function activate(event: KeyboardEvent, run: () => void) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  event.stopPropagation()
  run()
}

/**
 * 原位行间解释：不占横向宽度（原文一个字都不挪），只把这一行往下撑开。
 * 靠近行尾时往左收，保证不出阅读栏。
 */
function Note({ token }: { token: LensToken }) {
  const innerRef = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const inner = innerRef.current
    const line = inner?.closest('p')
    if (!inner || !line) return
    inner.style.marginLeft = '0px'
    inner.style.maxWidth = `${line.clientWidth}px`
    const over = inner.getBoundingClientRect().right - line.getBoundingClientRect().right
    if (over > 0) inner.style.marginLeft = `${-Math.ceil(over)}px`
  }, [token])

  let body: ReactNode
  if (token.falseFriend) {
    body = (
      <>
        <b className={s.noteNe}>≠</b> {token.falseFriend.not} · 是「{token.falseFriend.is}」
      </>
    )
  } else if (token.kata) {
    body = (
      <>
        <span className={s.romaji}>{token.kata.romaji}</span> → {token.gloss}
        <i className={s.tag}>{token.kata.tag}</i>
        {token.kata.wasei ? <i className={s.tag}>⚠和制</i> : null}
      </>
    )
  } else {
    body = token.gloss ?? '汉字词 · 照字面猜'
  }
  return (
    <span className={s.noteSlot}>
      <span className={s.note} ref={innerRef}>
        {body}
      </span>
    </span>
  )
}

function Bricks({ token, trailing }: { token: LensToken; trailing: string }) {
  const pieces = token.pieces ?? []
  const total = pieces.length + 1
  const brick = (text: string, gloss: string, order: number, negative: boolean) => (
    <span key={order} className={s.brick} style={{ '--r': total - 1 - order } as CSSProperties}>
      <span className={negative ? `${s.brickTx} ${s.neg}` : s.brickTx}>{text}</span>
      <span className={s.brickGloss}>{brickGloss(gloss)}</span>
      {/* 句末标点挂在最后一块积木的右肩上：不占排版宽度，永远不会孤零零掉到下一行。 */}
      {trailing && order === total - 1 ? <span className={s.brickPunct}>{trailing}</span> : null}
    </span>
  )
  return (
    <>
      <span className={s.bricks}>
        {brick(token.stem?.text ?? '', stemLabel(token), 0, false)}
        {pieces.map((piece, index) => brick(piece.text, piece.gloss, index + 1, !!piece.neg))}
      </span>
      {token.kata ? (
        <span className={s.restore}>
          <span className={s.romaji}>{token.kata.romaji}</span> → {token.stem?.gloss}
          <i className={s.tag}>{token.kata.tag}</i>
          {token.kata.wasei ? <i className={s.tag}>⚠和制</i> : null}
        </span>
      ) : null}
      {token.restore ? (
        <span className={s.restore}>
          <i className={s.tag}>标准形</i>
          {token.restore.join(' + ')}
        </span>
      ) : null}
      <span className={s.note}>
        <span className={s.noteArrow} aria-hidden="true">
          ←
        </span>{' '}
        倒着读：{composeTail(token)}
      </span>
    </>
  )
}

export function LensLine({
  sentence,
  view,
  open = null,
  folded,
  focus = null,
  probing = false,
  size = 'stage',
  onToken,
  onFold,
}: LensLineProps) {
  const { tokens, modifiers } = sentence

  // 展开成积木的尾巴，把紧跟着的句末标点一起收进积木行。
  const openTail = open !== null && !probing && tokens[open]?.kind === 'tail' ? open : -1
  const absorbed = new Set<number>()
  let trailing = ''
  if (openTail >= 0) {
    for (let at = openTail + 1; at < tokens.length && tokens[at].kind === 'punct' && /^[。！？!?、，…」』）)]+$/.test(tokens[at].text); at += 1) {
      absorbed.add(at)
      trailing += tokens[at].text
    }
  }

  const renderToken = (index: number): ReactNode => {
    const token = tokens[index]
    if (absorbed.has(index)) return null
    if (token.kind === 'punct') {
      return (
        <span key={index} className={focus ? `${s.punct} ${s.dim}` : s.punct}>
          {token.text}
        </span>
      )
    }
    const isOpen = open === index && !probing
    const dimmed = !!focus && !focus.has(index)
    const friendKey = token.falseFriend ? (token.key ?? token.stem?.key) : undefined
    const showNe = !!token.falseFriend && !view.known(friendKey)
    const className = [s.tok, token.final ? s.final : '', dimmed ? s.dim : '', isOpen ? s.open : ''].filter(Boolean).join(' ')
    const interactive = !!onToken
    const common = interactive
      ? {
          role: 'button' as const,
          tabIndex: 0,
          'aria-expanded': probing ? undefined : isOpen,
          // 鼠标点词不抢焦点：之后按住空格仍然是「核对整句」。
          onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault(),
          onClick: () => onToken(index),
          onKeyDown: (event: KeyboardEvent) => activate(event, () => onToken(index)),
        }
      : {}

    if (token.kind === 'tail') {
      if (isOpen) {
        return (
          <span key={index} className={`${className} ${s.split}`} data-tok={index} {...common}>
            <Bricks token={token} trailing={trailing} />
          </span>
        )
      }
      return (
        <span key={index} className={className} data-tok={index} data-long={token.text.length > 9} {...common}>
          <span className={s.tx} data-u={/^[xf]:/.test(token.stem?.key ?? 'x:') ? undefined : underline(view, token.stem?.key)}>
            {token.stem?.text}
          </span>
          {/* 假朋友的 ≠ 紧贴词干（勉強≠してない），不甩到整条尾巴后面。 */}
          {showNe ? <sup className={s.ne}>≠</sup> : null}
          {(token.pieces ?? []).map((piece, pieceIndex) => (
            <span
              key={pieceIndex}
              className={piece.neg ? `${s.tx} ${s.neg}` : s.tx}
              data-u={underline(view, piece.key)}
              data-piece={pieceIndex}
              onClick={
                probing && onToken
                  ? (event) => {
                      event.stopPropagation()
                      onToken(index, pieceIndex)
                    }
                  : undefined
              }
            >
              {piece.text}
            </span>
          ))}
        </span>
      )
    }

    const marked = token.kind === 'glue' || token.kind === 'kana' || token.kind === 'kata'
    const text = (
      <span className={token.neg ? `${s.tx} ${s.neg}` : s.tx} data-u={marked ? underline(view, token.key) : undefined}>
        {token.text}
      </span>
    )
    return (
      <span key={index} className={className} data-tok={index} data-long={token.text.length > 9} {...common}>
        <span className={s.head}>
          {text}
          {showNe && !isOpen ? <sup className={s.ne}>≠</sup> : null}
        </span>
        {isOpen ? <Note token={token} /> : null}
      </span>
    )
  }

  const nodes: ReactNode[] = []
  if (sentence.ghost) {
    nodes.push(
      <span key="ghost" className={focus ? `${s.ghost} ${s.dim}` : s.ghost} title="原文省略的主语">
        ({sentence.ghost})
      </span>,
    )
  }
  for (let index = 0; index < tokens.length; ) {
    const modifierIndex = modifiers.findIndex((modifier) => modifier.start === index)
    if (modifierIndex < 0) {
      nodes.push(renderToken(index))
      index += 1
      continue
    }
    const modifier = modifiers[modifierIndex]
    const isFolded = folded?.has(modifierIndex) ?? false
    if (isFolded) {
      nodes.push(
        <button
          key={`fold${modifierIndex}`}
          type="button"
          className={s.modFolded}
          aria-expanded={false}
          aria-label="展开定语"
          onClick={() => onFold?.(modifierIndex)}
        >
          {tokens[modifier.start].text.slice(0, 2)}…
        </button>,
      )
    } else {
      const inner: ReactNode[] = []
      for (let at = modifier.start; at <= modifier.end; at += 1) inner.push(renderToken(at))
      nodes.push(
        <span key={`mod${modifierIndex}`} className={s.mod}>
          {inner}
        </span>,
      )
    }
    nodes.push(
      <button
        key={`seam${modifierIndex}`}
        type="button"
        className={s.seam}
        aria-expanded={!isFolded}
        aria-label={isFolded ? '展开定语' : '折起定语'}
        onClick={() => onFold?.(modifierIndex)}
      >
        ·的
      </button>,
    )
    index = modifier.end + 1
  }

  return (
    <p className={s.line} data-size={size} data-long={sentence.text.length > 30} lang="ja">
      {nodes}
    </p>
  )
}
