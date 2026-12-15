import { ArrowDown, ArrowUp, ScanLine } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useRef, type PointerEvent as ReactPointerEvent } from 'react'

import { CHANNELS, CHANNEL_LABEL, CORPUS_BY_ID } from './corpus'
import { useHold, useXrayGesture } from './hooks'
import { LensLine } from './LensLine'
import { GATED_KEYS, countUnits, keyLabel, pickRefluxKey, sentenceKeys, tokenKeys } from './lens-utils'
import { LOOK_MS, MIN_DWELL_MS, createSession, reduce, type ChannelFilter, type Session } from './session'
import { forgetPassed, getLensState, recordClicks, recordPass, resolveProbe, type KnownView } from './store'
import s from './lens.module.css'

type StreamViewProps = {
  view: KnownView
  /** 当前是否在前台（切到「透镜」时保留进度但停掉键盘和计时）。 */
  active: boolean
  /** 累计真正读过的句数：不到 2 句时给一行新手微提示。 */
  readCount: number
  /** 还没做过片假名破译时，在片假名解释旁给一个轻入口。 */
  kataDone: boolean
  onOpenKata: () => void
  onOpenLens: () => void
}

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable)
}

export function StreamView({ view, active, readCount, kataDone, onOpenKata, onOpenLens }: StreamViewProps) {
  const [session, dispatch] = useReducer(reduce, undefined, () => createSession('all', getLensState().passed, Date.now()))
  const { active: peeking, start: holdStart, move: holdMove, clear: holdClear } = useHold(400)
  const swipe = useRef<{ x: number; y: number; at: number } | null>(null)
  const lookTimer = useRef<number | null>(null)

  const cancelLook = useCallback(() => {
    if (lookTimer.current !== null) {
      window.clearTimeout(lookTimer.current)
      lookTimer.current = null
    }
  }, [])

  useEffect(() => cancelLook, [cancelLook])

  const entry = session.queue[session.pos]
  const item = entry ? CORPUS_BY_ID.get(entry.id) : undefined
  const sentence = item?.sentence
  const probing = !!item?.probe && session.probe?.status === 'asking'

  /** 结算当前这一句：没点过的普通项各记一次熟悉。 */
  const settle = useCallback((current: Session, now: number) => {
    if (current.pos <= current.committed) return
    const currentEntry = current.queue[current.pos]
    const currentItem = currentEntry ? CORPUS_BY_ID.get(currentEntry.id) : undefined
    if (!currentItem) return
    if (now - current.enteredAt < MIN_DWELL_MS) return
    const clickedKeys = new Set(current.clicked.flatMap((index) => tokenKeys(currentItem.sentence.tokens[index])))
    const cleanKeys = sentenceKeys(currentItem.sentence).filter((key) => !clickedKeys.has(key) && !GATED_KEYS.has(key))
    recordPass({
      id: currentItem.id,
      channel: currentItem.channel,
      cleanKeys,
      units: countUnits(currentItem.sentence),
      assisted: current.clicked.length,
    })
  }, [])

  const goNext = useCallback(() => {
    const now = Date.now()
    cancelLook()
    settle(session, now)
    holdClear()
    // 只把「还有高危项没过关」的句子拿去出题。
    const items = getLensState().items
    const probeIds = session.queue
      .map((queued) => CORPUS_BY_ID.get(queued.id))
      .filter((queued) => queued?.probe?.keys.some((key) => (items[key]?.lv ?? 0) < 3 && items[key]?.manual !== true))
      .map((queued) => queued?.id ?? '')
    dispatch({ type: 'next', now, probeIds })
  }, [cancelLook, holdClear, session, settle])

  const goPrev = useCallback(() => {
    cancelLook()
    holdClear()
    dispatch({ type: 'prev', now: Date.now() })
  }, [cancelLook, holdClear])

  /** X 光：没开就开；已经在拍子里就手动快进一拍（1→2→3→退出），不用干等。 */
  const startXray = useCallback(() => {
    if (!sentence || probing) return
    cancelLook()
    dispatch({ type: 'xray', step: session.xray === 3 ? 0 : ((session.xray + 1) as 1 | 2 | 3) })
  }, [cancelLook, probing, sentence, session.xray])

  // X 光三拍：句尾拆片 → 找 を → 折定语。
  useEffect(() => {
    if (session.xray !== 1 && session.xray !== 2) return
    const next = session.xray === 1 ? 2 : 3
    const timer = window.setTimeout(() => dispatch({ type: 'xray', step: next }), session.xray === 1 ? 1500 : 1200)
    return () => window.clearTimeout(timer)
  }, [session.xray, session.pos])

  // 键盘：↑↓ / JK 切句，X = X 光，按住空格 = 核对。
  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target) || event.metaKey || event.ctrlKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'arrowdown' || key === 'j') {
        event.preventDefault()
        goNext()
      } else if (key === 'arrowup' || key === 'k') {
        event.preventDefault()
        goPrev()
      } else if (key === 'x') {
        startXray()
      } else if (key === 'escape') {
        dispatch({ type: 'close' })
      } else if (key === ' ' && !(event.target instanceof HTMLElement && event.target.closest('[role="button"],button,a'))) {
        event.preventDefault()
        if (!event.repeat) holdStart()
      }
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === ' ') holdClear()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [active, goNext, goPrev, holdClear, holdStart, startXray])

  const onToken = (index: number, piece?: number) => {
    if (!item || !sentence) return
    const token = sentence.tokens[index]
    if (probing && item.probe) {
      const { accept, keys } = item.probe
      const hit = accept.some((target) => target.token === index && (target.piece === undefined || target.piece === piece))
      if (hit) {
        resolveProbe(keys, true)
        dispatch({ type: 'probe-hit' })
        return
      }
      const near = accept.some((target) => target.token === index)
      if ((session.probe?.misses ?? 0) + 1 >= 2) resolveProbe(keys, false)
      dispatch({ type: 'probe-miss', near })
      return
    }
    cancelLook()
    dispatch({ type: 'toggle', index })
    if (session.open === index || session.clicked.includes(index)) return
    // 单击立刻出解释；停留够久才记进欠账池并安排回流。
    // 长尾巴里本来就认识的片（て、た…）不因为点开整条尾巴而被打回「不认识」。
    const keys = token.kind === 'tail' ? tokenKeys(token).filter((key) => !view.known(key)) : tokenKeys(token)
    const refluxKey = pickRefluxKey(keys, view.known)
    lookTimer.current = window.setTimeout(() => {
      lookTimer.current = null
      recordClicks(keys)
      dispatch({ type: 'mark', index, refluxKey })
    }, LOOK_MS)
  }

  const xrayGesture = useXrayGesture(startXray, !probing)

  /* ---- 空白处：按住核对 / 上下滑切句 ---- */
  const onStageDown = (event: ReactPointerEvent<HTMLElement>) => {
    const target = event.target as HTMLElement
    swipe.current = { x: event.clientX, y: event.clientY, at: event.timeStamp }
    if (target.closest('[data-tok],button,a,[data-noblank]')) return
    if (probing) return
    holdStart({ x: event.clientX, y: event.clientY })
  }
  const onStageMove = (event: ReactPointerEvent<HTMLElement>) => {
    holdMove({ x: event.clientX, y: event.clientY })
  }
  const onStageUp = (event: ReactPointerEvent<HTMLElement>) => {
    const from = swipe.current
    swipe.current = null
    const wasPeeking = peeking
    holdClear()
    if (!from || wasPeeking) return
    const dy = event.clientY - from.y
    const dx = event.clientX - from.x
    if (event.timeStamp - from.at < 700 && Math.abs(dy) > 56 && Math.abs(dy) > Math.abs(dx) * 1.4) {
      if (dy < 0) goNext()
      else goPrev()
    }
  }

  const switchChannel = useCallback(
    (channel: ChannelFilter) => {
      if (channel === session.channel) return
      const now = Date.now()
      cancelLook()
      settle(session, now)
      dispatch({ type: 'channel', channel, passed: getLensState().passed, now })
    },
    [cancelLook, session, settle],
  )

  const restart = useCallback(() => {
    forgetPassed(session.queue.map((queued) => queued.id))
    dispatch({ type: 'channel', channel: session.channel, passed: [], now: Date.now() })
  }, [session.channel, session.queue])

  /* ---- X 光 / 揭晓时的聚光 ---- */
  const focus = useMemo(() => {
    if (!sentence || !item) return null
    if (session.probe?.status === 'revealed' && item.probe) return new Set(item.probe.accept.map((target) => target.token))
    if (session.xray === 1 && sentence.finalIndex !== undefined) {
      const lit = new Set<number>()
      sentence.tokens.forEach((token, index) => {
        if (token.final) lit.add(index)
      })
      return lit
    }
    if (session.xray === 2) {
      const at = sentence.objectIndex
      if (at === undefined) return null
      const lit = new Set<number>([at])
      let back = at - 1
      if (back >= 0 && sentence.tokens[back].kind !== 'punct') {
        lit.add(back)
        // 「人の名前を」：把 の 连着的前半截也点亮。
        while (back - 2 >= 0 && sentence.tokens[back - 1].key === 'g:の' && sentence.tokens[back - 2].kind !== 'punct') {
          lit.add(back - 1)
          lit.add(back - 2)
          back -= 2
        }
      }
      return lit
    }
    return null
  }, [item, sentence, session.probe?.status, session.xray])

  const folded = useMemo(() => new Set(session.folded), [session.folded])

  let caption: string | null = null
  if (sentence && item) {
    if (session.probe && item.probe) {
      if (session.probe.status === 'right') caption = `对。${item.probe.ok}`
      else if (session.probe.status === 'revealed') caption = `答案在亮着的这块。${item.probe.ok}`
      else if (session.probe.misses > 0) caption = session.probe.near ? '就在这个词里，再准一点。' : '不是这块，再找找。'
      else caption = '直接点原文里决定答案的那一块。'
    } else if (session.xray === 1) {
      const final = sentence.finalIndex !== undefined ? sentence.tokens[sentence.finalIndex] : undefined
      caption = final ? `① 先看句尾：${final.text}${final.neg ? ' —— 红的是否定' : ''}` : '① 先看句尾'
    } else if (session.xray === 2) {
      caption = sentence.objectIndex !== undefined ? '② 找 を：亮着的就是被处理的对象' : '② 这句没有 を，主角直接看句尾前面'
    } else if (session.xray === 3) {
      caption = sentence.modifiers.length > 0 ? '③ 定语折起，只剩主干。点灰块可以展开' : '③ 没有定语，主干就是全句'
    }
  }

  const done = !item
  const total = session.queue.length
  const openToken = sentence && session.open !== null ? sentence.tokens[session.open] : undefined
  const offerKata = !kataDone && !!openToken?.kata && !session.probe

  return (
    <main className={s.stream} hidden={!active}>
      <nav className={s.channels} aria-label="生肉频道" role="tablist">
        {CHANNELS.map((channel) => (
          <button
            key={channel.id}
            type="button"
            role="tab"
            className={s.channel}
            aria-selected={session.channel === channel.id}
            onClick={() => switchChannel(channel.id)}
          >
            {channel.label}
          </button>
        ))}
      </nav>

      <section
        className={s.stage}
        aria-label="生肉阅读区"
        onPointerDown={onStageDown}
        onPointerMove={onStageMove}
        onPointerUp={onStageUp}
        onPointerCancel={() => {
          swipe.current = null
          holdClear()
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        {done ? (
          <div className={s.column}>
            <div className={s.endCard} data-noblank>
              <p className={s.endTitle}>这一轮 {total} 句读完了。</p>
              <p className={s.endBody}>没点开就读过去的，眼镜已经替你悄悄摘掉了一层。</p>
              <div className={s.endActions}>
                <button type="button" className={s.primary} onClick={restart}>
                  再读一轮
                </button>
                <button type="button" className={s.ghostBtn} onClick={onOpenLens}>
                  去透镜贴自己的生肉
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className={s.column} key={`${session.pos}:${entry.id}`} data-dir={session.direction}>
            <div className={s.meta}>
              <span>{item.src}</span>
              <span className={s.metaCount}>
                {session.pos + 1} / {total}
              </span>
              {entry.reflux ? <span className={s.reflux}>回流 · {keyLabel(entry.reflux)}</span> : null}
            </div>

            {session.probe && item.probe ? (
              <div className={s.probe} role="status">
                <span className={s.probeTag}>指给我看</span>
                <p className={s.probeQ}>{item.probe.q}</p>
              </div>
            ) : null}

            <div className={s.sentenceWrap} {...xrayGesture}>
              <LensLine
                sentence={sentence as NonNullable<typeof sentence>}
                view={view}
                open={session.open}
                folded={folded}
                focus={focus}
                probing={probing}
                onToken={onToken}
                onFold={(modifier) => dispatch({ type: 'fold', modifier })}
              />
            </div>

            <p className={s.caption} aria-live="polite">
              {caption}
              {offerKata ? (
                <button type="button" className={s.textBtn} onClick={onOpenKata}>
                  片假名总要靠罗马音？30 词破译
                </button>
              ) : null}
            </p>
          </div>
        )}

        {peeking && item ? (
          <div className={s.peek} role="status">
            <p className={s.peekText}>{item.zh}</p>
            <span className={s.peekHint}>松手消失</span>
          </div>
        ) : null}
      </section>

      {readCount < 2 && !done ? (
        <p className={s.coach}>
          <span className={s.coachTouch}>点带线词看意思 · 长按空白核对 · 上滑下一句</span>
          <span className={s.coachKeys}>点带线词看意思 · 按住空格核对 · ↓ 下一句</span>
        </p>
      ) : null}

      <footer className={s.dock}>
        <button type="button" className={s.dockBtn} onClick={goPrev} disabled={session.pos === 0} aria-label="上一句">
          <ArrowUp size={20} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`${s.dockBtn} ${s.dockXray}`}
          onClick={startXray}
          disabled={done || probing}
          data-on={session.xray > 0}
          aria-label={session.xray > 0 ? `X 光第 ${session.xray} 拍，点一下快进` : 'X 光'}
        >
          <ScanLine size={18} aria-hidden="true" />
          <span>{session.xray > 0 ? `${session.xray} / 3` : 'X 光'}</span>
        </button>
        <button
          type="button"
          className={`${s.dockBtn} ${s.dockHold}`}
          disabled={done}
          data-on={peeking}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            holdStart()
          }}
          onPointerUp={holdClear}
          onPointerCancel={holdClear}
          onKeyDown={(event) => {
            if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) holdStart()
          }}
          onKeyUp={holdClear}
          onBlur={holdClear}
          onContextMenu={(event) => event.preventDefault()}
        >
          按住 · 核对整句
        </button>
        <button type="button" className={`${s.dockBtn} ${s.dockNext}`} onClick={goNext} disabled={done} aria-label="下一句">
          <ArrowDown size={20} aria-hidden="true" />
        </button>
      </footer>

      <p className={s.srOnly}>
        {item ? `${CHANNEL_LABEL[item.channel]}：${sentence?.text ?? ''}` : '本轮已读完'}
      </p>
    </main>
  )
}
