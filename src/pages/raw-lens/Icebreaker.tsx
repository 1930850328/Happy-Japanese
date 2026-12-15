import { ArrowRight } from 'lucide-react'
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'

import { CursiveMorph } from './CursiveMorph'
import { useHold } from './hooks'
import { isKanji } from './kana'
import { GLUE_ORIGINS } from './lexicon'
import s from './lens.module.css'

type Phase = { kind: 'win' } | { kind: 'glue'; step: number } | { kind: 'verify'; index: number } | { kind: 'egg' }

/** 首屏：100% 正向汉字、零假朋友的一句真日语。{} 里是胶水。 */
const WIN_LINE = '昨日、東京{の}映画館{で}友達{と}映画{を}見{た}。'

/** 12 个胶水分 4 组，每组一句话把它们串起来。 */
const GROUP_LINES = [
  '私{は}東京{の}映画{を}見{た}。',
  '彼{が}公園{で}友達{に}本{を}渡し{た}。',
  '私{も}友達{と}東京{に}行っ{た}。',
  '今日{は}行か{ない}。家{で}映画{を}見{て}、寝{ます}。',
]
const GROUP_SIZE = 3

/** 收尾验收：5 句零标注真日语。 */
const VERIFY: { ja: string; zh: string }[] = [
  { ja: '私は毎日、電車で学校に行きます。', zh: '我每天坐电车去学校。' },
  { ja: '友達も日本の音楽が好きです。', zh: '朋友也喜欢日本的音乐。' },
  { ja: '今日は時間がない。明日、図書館に行きます。', zh: '今天没时间。明天去图书馆。' },
  { ja: '家で映画を見て、友達と公園に行った。', zh: '在家看了电影，然后和朋友去了公园。' },
  { ja: '彼女は毎日、図書館で勉強します。', zh: '她每天在图书馆学习。' },
]

type Part = { text: string; kind: 'kanji' | 'glue' | 'okuri' | 'punct' }

function parseLine(line: string): Part[] {
  const parts: Part[] = []
  for (const chunk of line.split(/(\{[^}]+\})/).filter(Boolean)) {
    if (chunk.startsWith('{')) {
      parts.push({ text: chunk.slice(1, -1), kind: 'glue' })
      continue
    }
    for (const ch of chunk) {
      const kind: Part['kind'] = isKanji(ch) ? 'kanji' : /[、。]/.test(ch) ? 'punct' : 'okuri'
      const last = parts[parts.length - 1]
      if (last && last.kind === kind) last.text += ch
      else parts.push({ text: ch, kind })
    }
  }
  return parts
}

/** 已点亮的胶水 = 当前步及之前的全部（です·ます 一起亮）。 */
function litSet(step: number): Set<string> {
  const lit = new Set<string>()
  GLUE_ORIGINS.slice(0, step + 1).forEach((origin) => origin.keys.forEach((key) => lit.add(key.slice(2))))
  return lit
}

function GlueLine({ line, lit, now }: { line: string; lit: Set<string> | 'none'; now?: Set<string> }) {
  return (
    <p className={s.iceLine} lang="ja">
      {parseLine(line).map((part, index) => {
        if (part.kind !== 'glue') {
          return (
            <span key={index} data-kind={part.kind}>
              {part.text}
            </span>
          )
        }
        const isLit = lit !== 'none' && lit.has(part.text)
        return (
          <span key={index} data-kind="glue" data-lit={isLit} data-now={now?.has(part.text) ?? false}>
            {part.text}
          </span>
        )
      })}
    </p>
  )
}

type IcebreakerProps = {
  /** learned = 12 个胶水都点亮过了；thenKata = 接着去做片假名破译。 */
  onDone: (learned: boolean, thenKata?: boolean) => void
}

export function Icebreaker({ onDone }: IcebreakerProps) {
  const [phase, setPhase] = useState<Phase>({ kind: 'win' })
  const { active: peeking, start: holdStart, clear: holdClear } = useHold(400)

  const advance = useCallback(() => {
    holdClear()
    setPhase((current) => {
      if (current.kind === 'win') return { kind: 'glue', step: 0 }
      if (current.kind === 'glue') {
        return current.step + 1 < GLUE_ORIGINS.length ? { kind: 'glue', step: current.step + 1 } : { kind: 'verify', index: 0 }
      }
      if (current.kind === 'verify') {
        return current.index + 1 < VERIFY.length ? { kind: 'verify', index: current.index + 1 } : { kind: 'egg' }
      }
      return current
    })
  }, [holdClear])

  const finish = useCallback(() => onDone(true), [onDone])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('button,a')) return
      if (event.key === 'ArrowRight' || event.key === 'Enter') {
        event.preventDefault()
        if (phase.kind === 'egg') finish()
        else advance()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [advance, finish, phase.kind])

  const totalSteps = 1 + GLUE_ORIGINS.length + VERIFY.length + 1
  const done =
    phase.kind === 'win' ? 0 : phase.kind === 'glue' ? 1 + phase.step : phase.kind === 'verify' ? 1 + GLUE_ORIGINS.length + phase.index : totalSteps - 1
  const progress = { '--p': `${Math.round((done / (totalSteps - 1)) * 100)}%` } as CSSProperties

  let body: ReactNode
  let foot: ReactNode

  if (phase.kind === 'win') {
    body = (
      <>
        <GlueLine line={WIN_LINE} lit="none" />
        <h1 className={s.iceTitle}>你已经看懂六成了。</h1>
        <p className={s.iceText}>灰色的是胶水，一共就十来个。</p>
      </>
    )
    foot = (
      <>
        <button type="button" className={s.primary} onClick={advance}>
          把胶水点亮
          <ArrowRight size={18} aria-hidden="true" />
        </button>
        <button type="button" className={s.ghostBtn} onClick={() => onDone(false)}>
          跳过，直接看生肉
        </button>
      </>
    )
  } else if (phase.kind === 'glue') {
    const origin = GLUE_ORIGINS[phase.step]
    const group = Math.floor(phase.step / GROUP_SIZE)
    const now = new Set(origin.keys.map((key) => key.slice(2)))
    body = (
      <>
        <p className={s.iceEyebrow}>
          胶水 {phase.step + 1} / {GLUE_ORIGINS.length} · 第 {group + 1} 组
        </p>
        <CursiveMorph key={origin.key} from={origin.from} to={origin.to} suffix={origin.suffix} />
        <p className={s.sticker} key={`sticker-${origin.key}`}>
          {origin.sticker}
        </p>
        <p className={s.iceOrigin}>{origin.origin}</p>
        <GlueLine line={GROUP_LINES[group]} lit={litSet(phase.step)} now={now} />
      </>
    )
    foot = (
      <button type="button" className={s.primary} onClick={advance}>
        {phase.step + 1 < GLUE_ORIGINS.length ? '下一个' : '12 个都亮了，裸读试试'}
        <ArrowRight size={18} aria-hidden="true" />
      </button>
    )
  } else if (phase.kind === 'verify') {
    const current = VERIFY[phase.index]
    body = (
      <>
        <p className={s.iceEyebrow}>
          零标注裸读 {phase.index + 1} / {VERIFY.length}
        </p>
        <p className={`${s.iceLine} ${s.iceBare}`} lang="ja" key={phase.index}>
          {current.ja}
        </p>
        <p className={s.iceText}>心里过一遍意思，再按住核对。</p>
        {peeking ? (
          <div className={s.peek} role="status">
            <p className={s.peekText}>{current.zh}</p>
            <span className={s.peekHint}>松手消失</span>
          </div>
        ) : null}
      </>
    )
    foot = (
      <div className={s.iceRow}>
        <button
          type="button"
          className={`${s.dockBtn} ${s.dockHold}`}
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
        <button type="button" className={`${s.primary} ${s.iceNext}`} onClick={advance}>
          看懂了
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
    )
  } else {
    body = (
      <>
        <p className={s.iceEyebrow}>彩蛋 · 第一个假朋友</p>
        <p className={`${s.iceLine} ${s.iceBare}`} lang="ja">
          彼女は毎日、図書館で
          <span className={s.eggWord}>
            勉強<sup className={s.ne}>≠</sup>
          </span>
          します。
        </p>
        <h1 className={s.iceTitle}>勉強 ≠ 勉强，是「学习」。</h1>
        <p className={s.iceText}>
          她不是在图书馆硬撑，是每天在图书馆学习。这种长得像中文的假朋友，透镜会主动标出来。
        </p>
      </>
    )
    foot = (
      <>
        <button type="button" className={s.primary} onClick={finish}>
          戴上眼镜，看生肉
          <ArrowRight size={18} aria-hidden="true" />
        </button>
        <button type="button" className={s.ghostBtn} onClick={() => onDone(true, true)}>
          先花三分钟破译片假名（30 词）
        </button>
      </>
    )
  }

  return (
    <main className={s.ice}>
      <header className={s.iceTop}>
        <span className={s.iceProgress} style={progress} role="progressbar" aria-label="破冰进度" aria-valuemin={0} aria-valuemax={totalSteps - 1} aria-valuenow={done}>
          <i />
        </span>
        {phase.kind !== 'win' ? (
          <button type="button" className={s.iceSkip} onClick={() => onDone(false)}>
            跳过
          </button>
        ) : null}
      </header>
      <section className={s.iceBody} data-phase={phase.kind}>
        {body}
      </section>
      <footer className={s.iceFoot}>{foot}</footer>
    </main>
  )
}
