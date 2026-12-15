/**
 * 生肉流的会话逻辑（纯 reducer）：排队、回流、「指给我看」的穿插、X 光三拍。
 */
import { CORPUS, CORPUS_BY_ID, CORPUS_KEYS, type ChannelId, type CorpusItem } from './corpus'

export type ChannelFilter = ChannelId | 'all'

export type Entry = {
  id: string
  /** 回流：这句是为了哪个欠账项排回来的。 */
  reflux?: string
  /** 这一次以「指给我看」的形式出现。 */
  probe?: boolean
}

export type ProbePhase = { status: 'asking' | 'right' | 'revealed'; misses: number; near: boolean }

export type XrayStep = 0 | 1 | 2 | 3

export type Session = {
  channel: ChannelFilter
  queue: Entry[]
  pos: number
  /** 已经结算过的最远位置（往回翻再往前不重复记账）。 */
  committed: number
  sinceProbe: number
  open: number | null
  clicked: number[]
  folded: number[]
  xray: XrayStep
  probe: ProbePhase | null
  enteredAt: number
  direction: 1 | -1
}

/** 每 ~10 句穿插一次「指给我看」。 */
export const PROBE_GAP = 9
/** 停留不足这么久的「切过」不算读过，防止狂划刷熟悉度。 */
export const MIN_DWELL_MS = 1200
/** 解释停留超过这么久才算「点开看了」，双击 X 光时一闪而过的不算。 */
export const LOOK_MS = 380

export type Action =
  | { type: 'channel'; channel: ChannelFilter; passed: string[]; now: number }
  | { type: 'next'; now: number; probeIds: string[] }
  | { type: 'prev'; now: number }
  | { type: 'toggle'; index: number }
  | { type: 'mark'; index: number; refluxKey?: string }
  | { type: 'close' }
  | { type: 'fold'; modifier: number }
  | { type: 'xray'; step: XrayStep }
  | { type: 'probe-hit' }
  | { type: 'probe-miss'; near: boolean }

function inChannel(channel: ChannelFilter): CorpusItem[] {
  if (channel !== 'all') return CORPUS.filter((item) => item.channel === channel)
  // 「全部」：四个频道轮流出，难度随序号递进。
  const groups = new Map<ChannelId, CorpusItem[]>()
  for (const item of CORPUS) groups.set(item.channel, [...(groups.get(item.channel) ?? []), item])
  const lists = [...groups.values()]
  const longest = Math.max(...lists.map((list) => list.length))
  const mixed: CorpusItem[] = []
  for (let row = 0; row < longest; row += 1) for (const list of lists) if (list[row]) mixed.push(list[row])
  return mixed
}

export function buildQueue(channel: ChannelFilter, passed: string[]): Entry[] {
  const seen = new Set(passed)
  const items = inChannel(channel)
  const fresh = items.filter((item) => !seen.has(item.id))
  const order = fresh.length > 0 ? [...fresh, ...items.filter((item) => seen.has(item.id))] : items
  return order.map((item) => ({ id: item.id }))
}

export function createSession(channel: ChannelFilter, passed: string[], now: number): Session {
  return {
    channel,
    queue: buildQueue(channel, passed),
    pos: 0,
    committed: -1,
    sinceProbe: 0,
    open: null,
    clicked: [],
    folded: [],
    xray: 0,
    probe: null,
    enteredAt: now,
    direction: 1,
  }
}

/** 换句时清空的逐句状态。 */
function fresh(now: number): Pick<Session, 'open' | 'clicked' | 'folded' | 'xray' | 'probe' | 'enteredAt'> {
  return { open: null, clicked: [], folded: [], xray: 0, probe: null, enteredAt: now }
}

/** 把含欠账项的句子排到后面几句回流。 */
function scheduleReflux(session: Session, key: string): Entry[] {
  const { queue, pos } = session
  const currentId = queue[pos]?.id
  if (queue.some((entry, index) => index > pos && entry.reflux === key)) return queue
  const has = (id: string) => id !== currentId && (CORPUS_KEYS.get(id)?.has(key) ?? false)

  const upcoming = queue.findIndex((entry, index) => index > pos && has(entry.id))
  const target = Math.min(pos + 3, queue.length)
  if (upcoming >= 0) {
    const next = [...queue]
    const [entry] = next.splice(upcoming, 1)
    next.splice(Math.min(Math.max(upcoming <= target ? upcoming : target, pos + 1), next.length), 0, { ...entry, reflux: key })
    return next
  }
  // 后面没有了：从整个语料里找一句含它的再排回来。
  const pool = CORPUS.filter((item) => has(item.id) && (session.channel === 'all' || item.channel === session.channel))
  const again = pool[0] ?? CORPUS.find((item) => has(item.id))
  // 同一句一轮里最多回来一次：欠账会回流，但队列不会被越点越长。
  const queued = (id: string) => queue.filter((entry) => entry.id === id).length
  const next = [...queue]
  if (again) {
    if (queued(again.id) < 2) next.splice(target, 0, { id: again.id, reflux: key })
  } else if (currentId && CORPUS_KEYS.get(currentId)?.has(key) && queued(currentId) < 2) {
    // 全语料只有眼前这句含它：隔几句让原句自己回来一次。
    next.splice(Math.min(pos + 4, next.length), 0, { id: currentId, reflux: key })
  }
  return next
}

export function reduce(session: Session, action: Action): Session {
  switch (action.type) {
    case 'channel':
      return createSession(action.channel, action.passed, action.now)

    case 'next': {
      if (session.pos >= session.queue.length) return session
      const pos = session.pos + 1
      let queue = session.queue
      let sinceProbe = session.sinceProbe + 1
      let probe: ProbePhase | null = null
      if (pos < queue.length && sinceProbe >= PROBE_GAP) {
        const wanted = new Set(action.probeIds)
        const at = queue.findIndex((entry, index) => index >= pos && wanted.has(entry.id) && !!CORPUS_BY_ID.get(entry.id)?.probe)
        if (at >= 0) {
          queue = [...queue]
          const [entry] = queue.splice(at, 1)
          queue.splice(pos, 0, { ...entry, probe: true })
          probe = { status: 'asking', misses: 0, near: false }
          sinceProbe = 0
        }
      }
      return {
        ...session,
        ...fresh(action.now),
        queue,
        pos,
        sinceProbe,
        probe,
        committed: Math.max(session.committed, session.pos),
        direction: 1,
      }
    }

    case 'prev': {
      if (session.pos <= 0) return session
      return { ...session, ...fresh(action.now), pos: session.pos - 1, direction: -1 }
    }

    case 'toggle':
      return session.open === action.index ? { ...session, open: null } : { ...session, open: action.index, xray: 0 }

    // 解释真的被看了一眼（停留够久）才记账：进欠账池、排回流。
    case 'mark': {
      if (session.open !== action.index || session.clicked.includes(action.index)) return session
      const queue = action.refluxKey ? scheduleReflux(session, action.refluxKey) : session.queue
      return { ...session, clicked: [...session.clicked, action.index], queue }
    }

    case 'close':
      return session.open === null && session.xray === 0 ? session : { ...session, open: null, xray: 0 }

    case 'fold': {
      const folded = session.folded.includes(action.modifier)
        ? session.folded.filter((index) => index !== action.modifier)
        : [...session.folded, action.modifier]
      return { ...session, folded }
    }

    case 'xray': {
      const item = CORPUS_BY_ID.get(session.queue[session.pos]?.id ?? '')
      if (!item) return session
      const { sentence } = item
      if (action.step === 0) return { ...session, xray: 0, open: null, folded: [] }
      if (action.step === 1) {
        const final = sentence.finalIndex
        const tail = final !== undefined && sentence.tokens[final].kind === 'tail'
        const clicked = final !== undefined && !session.clicked.includes(final) ? [...session.clicked, final] : session.clicked
        return { ...session, xray: 1, folded: [], open: tail ? (final as number) : null, clicked }
      }
      if (action.step === 2) return { ...session, xray: 2, open: null }
      return { ...session, xray: 3, open: null, folded: sentence.modifiers.map((_, index) => index) }
    }

    case 'probe-hit':
      return session.probe ? { ...session, probe: { ...session.probe, status: 'right' } } : session

    case 'probe-miss': {
      if (!session.probe || session.probe.status !== 'asking') return session
      const misses = session.probe.misses + 1
      return { ...session, probe: { status: misses >= 2 ? 'revealed' : 'asking', misses, near: action.near } }
    }
  }
}
