import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'

import styles from '../LandingPage.module.css'
import {
  ASSIST,
  ASSIST_STOPS,
  BUCKETS,
  GLOSS,
  GRADES,
  LYRICS,
  NOTE,
  NOTE_QUIZ,
  REVIEW,
  SCALE,
  SONG_MS,
} from './content'
import { Daruma } from './Daruma'
import { Ruby } from './Ruby'

/* ================================================================== */
/* 1 · 21 天阅读课 — read a real note, answer, see the evidence          */
/* ================================================================== */

function ReadingTab() {
  const [kana, setKana] = useState(true)
  const [open, setOpen] = useState<string | null>(null)
  const [qi, setQi] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [score, setScore] = useState(0)

  const done = qi >= NOTE_QUIZ.length
  const q = NOTE_QUIZ[Math.min(qi, NOTE_QUIZ.length - 1)]
  const evidence = picked !== null && !done ? q.evidence : -1

  const pick = (i: number) => {
    if (picked !== null) return
    setPicked(i)
    if (i === q.answer) setScore((s) => s + 1)
  }
  const next = () => {
    setQi((v) => v + 1)
    setPicked(null)
  }
  const restart = () => {
    setQi(0)
    setPicked(null)
    setScore(0)
  }

  return (
    <div className={styles.reading}>
      <article className={styles.note}>
        <header className={styles.noteHead}>
          <span className={styles.tag}>第 12 天 · 留言条</span>
          <button type="button" className={styles.switch} aria-pressed={kana} onClick={() => setKana((k) => !k)}>
            <i aria-hidden="true" />
            假名
          </button>
        </header>
        <div className={styles.noteBody} lang="ja">
          {NOTE.map((line, li) => (
            <p key={li} data-evidence={evidence === li} data-sign={li === NOTE.length - 1}>
              {line.tokens.map((t, ti) => {
                const id = `${li}-${ti}`
                return (
                  <button
                    key={id}
                    type="button"
                    className={styles.word}
                    data-open={open === id}
                    onClick={() => setOpen(open === id ? null : id)}
                    onBlur={() => setOpen((v) => (v === id ? null : v))}
                  >
                    <Ruby parts={t.parts} show={kana} />
                    <span className={styles.tip} role="tooltip" lang="zh">
                      {t.zh}
                    </span>
                  </button>
                )
              })}
            </p>
          ))}
        </div>
        <p className={styles.hint}>点任意一个词，看它的意思。</p>
      </article>

      <div className={styles.ask}>
        {done ? (
          <div className={styles.result}>
            <p className={styles.kicker}>读完了</p>
            <p className={styles.resultBig}>
              {score}/{NOTE_QUIZ.length}
            </p>
            <p className={styles.resultText}>
              {score === NOTE_QUIZ.length ? '全对。' : '差一点。'}这张留言条会在 1 天、3 天、7 天后再回来找你——到时候还读得懂，才算真的会了。
            </p>
            <button type="button" className={styles.btnGhostSm} onClick={restart}>
              <RotateCcw size={14} aria-hidden="true" /> 再读一遍
            </button>
          </div>
        ) : (
          <>
            <div className={styles.rowBetween}>
              <span className={styles.kicker}>
                读完回答 {qi + 1}/{NOTE_QUIZ.length}
              </span>
              <span className={styles.dots} aria-hidden="true">
                {NOTE_QUIZ.map((_, i) => (
                  <i key={i} data-state={i < qi ? 'done' : i === qi ? 'now' : 'todo'} />
                ))}
              </span>
            </div>
            <p className={styles.askQ} key={qi}>
              {q.q}
            </p>
            <div className={styles.choices} role="group" aria-label="选项">
              {q.options.map((o, i) => (
                <button
                  key={o}
                  type="button"
                  disabled={picked !== null}
                  data-state={picked === null ? 'idle' : i === q.answer ? 'right' : i === picked ? 'wrong' : 'off'}
                  onClick={() => pick(i)}
                >
                  <span>{o}</span>
                  {picked !== null && i === q.answer && <Check size={16} strokeWidth={3} aria-hidden="true" />}
                  {picked !== null && i === picked && i !== q.answer && <X size={16} strokeWidth={3} aria-hidden="true" />}
                </button>
              ))}
            </div>
            <div className={styles.verdict} data-show={picked !== null} aria-live="polite">
              {picked !== null && (
                <>
                  <p>
                    <b data-ok={picked === q.answer}>{picked === q.answer ? '答对了。' : '再看一眼。'}</b>
                    {q.why}
                    <span>证据已经在留言条里标出来了。</span>
                  </p>
                  <button type="button" className={styles.btnDarkSm} onClick={next}>
                    {qi === NOTE_QUIZ.length - 1 ? '看结果' : '下一题'} <ArrowRight size={14} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/* ================================================================== */
/* 2 · 假名脱拐杖 — drag along the course, watch the crutches leave      */
/* ================================================================== */

function AssistTab() {
  const [stop, setStop] = useState(0)
  const [idx, setIdx] = useState(0)
  const [peek, setPeek] = useState(false)
  const s = ASSIST[idx]
  const eff = peek ? 0 : stop
  const go = (d: number) => setIdx((v) => (v + d + ASSIST.length) % ASSIST.length)
  const crutches = [
    { label: '罗马音', on: eff < 1 },
    { label: '中文', on: eff < 2 },
    { label: '假名', on: eff < 3 },
  ]

  return (
    <div className={styles.assist}>
      <div className={styles.rowBetween}>
        <div className={styles.crutches} aria-label="当前的辅助">
          {crutches.map((c) => (
            <span key={c.label} data-on={c.on}>
              {c.label}
            </span>
          ))}
        </div>
        <div className={styles.pager}>
          <button type="button" onClick={() => go(-1)} aria-label="上一句">
            <ChevronLeft size={16} />
          </button>
          <span>
            {idx + 1} / {ASSIST.length}
          </span>
          <button type="button" onClick={() => go(1)} aria-label="下一句">
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className={styles.assistStage}>
        <p className={styles.assistJa} lang="ja" key={idx}>
          {s.tokens.map((t, i) => (
            <span key={i} className={styles.tok} style={{ '--i': i } as CSSProperties}>
              <span className={styles.tokJa}>
                <Ruby parts={t.parts} show={eff < 3} />
              </span>
              <span className={styles.ro} data-on={eff < 1} lang="ja-Latn">
                {t.ro}
              </span>
            </span>
          ))}
        </p>
        <p className={styles.assistZh} data-on={eff < 2}>
          {s.zh}
        </p>
      </div>

      <div className={styles.rail}>
        <input
          type="range"
          min={0}
          max={ASSIST_STOPS.length - 1}
          step={1}
          value={stop}
          onChange={(e) => setStop(Number(e.target.value))}
          aria-label="拖到课程的第几天"
          aria-valuetext={`第 ${ASSIST_STOPS[stop].day} 天：${ASSIST_STOPS[stop].note}`}
          style={{ '--p': stop / (ASSIST_STOPS.length - 1) } as CSSProperties}
        />
        <div className={styles.ticks}>
          {ASSIST_STOPS.map((st, k) => (
            <button key={st.day} type="button" data-on={stop === k} data-past={k < stop} onClick={() => setStop(k)} tabIndex={-1}>
              <b>第 {st.day} 天</b>
              <span>{st.note}</span>
            </button>
          ))}
        </div>
      </div>

      <div className={styles.assistFoot}>
        <p className={styles.hint}>拖动滑块，看辅助是怎么随着课程一层层退场的。</p>
        <button
          type="button"
          className={styles.peek}
          disabled={stop === 0}
          onPointerDown={() => setPeek(true)}
          onPointerUp={() => setPeek(false)}
          onPointerLeave={() => setPeek(false)}
          onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && setPeek(true)}
          onKeyUp={() => setPeek(false)}
          onBlur={() => setPeek(false)}
        >
          <Eye size={15} aria-hidden="true" /> 按住偷看
        </button>
      </div>
    </div>
  )
}

/* ================================================================== */
/* 3 · 日歌逐词高亮 — karaoke with a tiny music box                      */
/* ================================================================== */

function splitTerms(ja: string, terms: readonly string[]) {
  const out: { text: string; term?: string; from: number }[] = []
  let i = 0
  while (i < ja.length) {
    const term = terms.find((t) => ja.startsWith(t, i))
    if (term) {
      out.push({ text: term, term, from: i })
      i += term.length
      continue
    }
    const last = out[out.length - 1]
    if (last && !last.term) last.text += ja[i]
    else out.push({ text: ja[i], from: i })
    i += 1
  }
  return out
}

function ping(ctx: AudioContext, freq: number) {
  const t = ctx.currentTime
  const out = ctx.createGain()
  out.gain.setValueAtTime(0.0001, t)
  out.gain.exponentialRampToValueAtTime(0.16, t + 0.012)
  out.gain.exponentialRampToValueAtTime(0.0001, t + 1.2)
  out.connect(ctx.destination)

  const body = ctx.createOscillator()
  body.type = 'triangle'
  body.frequency.value = freq
  body.connect(out)

  const shimmer = ctx.createOscillator()
  shimmer.type = 'sine'
  shimmer.frequency.value = freq * 2
  const shimmerGain = ctx.createGain()
  shimmerGain.gain.value = 0.3
  shimmer.connect(shimmerGain).connect(out)

  body.start(t)
  shimmer.start(t)
  body.stop(t + 1.3)
  shimmer.stop(t + 1.3)
}

function SongTab() {
  const [ms, setMs] = useState(11900)
  const [playing, setPlaying] = useState(false)
  const [sound, setSound] = useState(true)
  const [picked, setPicked] = useState('でもいい')
  const msRef = useRef(11900)
  const slotRef = useRef(-1)
  const soundRef = useRef(true)
  const audioRef = useRef<AudioContext | null>(null)
  const segs = useMemo(() => LYRICS.map((l) => splitTerms(l.ja, l.terms)), [])

  useEffect(() => {
    soundRef.current = sound
  }, [sound])

  useEffect(
    () => () => {
      void audioRef.current?.close()
    },
    [],
  )

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      const t = (msRef.current + (now - last)) % SONG_MS
      last = now
      msRef.current = t
      setMs(t)

      const li = LYRICS.findIndex((l) => t >= l.start && t < l.end)
      if (li >= 0) {
        const line = LYRICS[li]
        const step = Math.min(7, Math.floor(((t - line.start) / (line.end - line.start)) * 8))
        const slot = li * 8 + step
        if (slot !== slotRef.current) {
          slotRef.current = slot
          if (soundRef.current && audioRef.current) ping(audioRef.current, SCALE[line.notes[step]])
        }
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  const seek = (v: number) => {
    const t = Math.max(0, Math.min(SONG_MS - 1, v))
    msRef.current = t
    slotRef.current = -1
    setMs(t)
  }

  const toggle = () => {
    if (!audioRef.current && 'AudioContext' in window) audioRef.current = new AudioContext()
    void audioRef.current?.resume()
    setPlaying((p) => !p)
  }

  const active = LYRICS.findIndex((l) => ms >= l.start && ms < l.end)
  const shown = [active - 1, active, active + 1].filter((i) => i >= 0 && i < LYRICS.length)
  const g = GLOSS[picked]

  return (
    <div className={styles.song}>
      <div className={styles.songMain}>
        <div className={styles.songHead}>
          <span className={styles.cover} aria-hidden="true" lang="ja" data-playing={playing}>
            朝
          </span>
          <div className={styles.songMeta}>
            <p className={styles.songTitle} lang="ja">
              朝のひかり
              <span className={styles.eq} data-playing={playing} aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
            </p>
            <p className={styles.songSub}>入门曲库 · 6 句 · 只用你学过的词</p>
          </div>
          <button
            type="button"
            className={styles.iconBtn}
            aria-pressed={sound}
            aria-label={sound ? '关闭八音盒声音' : '打开八音盒声音'}
            onClick={() => setSound((v) => !v)}
          >
            {sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <button type="button" className={styles.playBtn} onClick={toggle} aria-label={playing ? '暂停' : '播放'}>
            {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
          </button>
        </div>

        <ol className={styles.lyrics}>
          {shown.map((i) => {
            const line = LYRICS[i]
            const isActive = i === active
            const p = isActive ? (ms - line.start) / (line.end - line.start) : i < active ? 1 : 0
            const lit = Math.floor(p * line.ja.length * 1.1)
            return (
              <li key={line.start} data-active={isActive}>
                <button
                  type="button"
                  className={styles.lineSeek}
                  onClick={() => seek(line.start + 1)}
                  aria-label={`跳到这一句：${line.zh}`}
                />
                <p className={styles.lyricJa} lang="ja">
                  {segs[i].map((sg) => {
                    const chars = [...sg.text].map((c, k) => (
                      <span key={k} data-lit={sg.from + k < lit}>
                        {c}
                      </span>
                    ))
                    return sg.term ? (
                      <button
                        key={sg.from}
                        type="button"
                        className={styles.term}
                        data-picked={picked === sg.term}
                        onClick={() => setPicked(sg.term!)}
                      >
                        {chars}
                      </button>
                    ) : (
                      <span key={sg.from}>{chars}</span>
                    )
                  })}
                </p>
                <p className={styles.lyricZh}>{line.zh}</p>
              </li>
            )
          })}
        </ol>

        <div
          className={styles.progress}
          role="slider"
          tabIndex={0}
          aria-label="播放进度"
          aria-valuemin={0}
          aria-valuemax={SONG_MS / 1000}
          aria-valuenow={Math.floor(ms / 1000)}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            seek(((e.clientX - r.left) / r.width) * SONG_MS)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') seek(msRef.current + 2000)
            if (e.key === 'ArrowLeft') seek(msRef.current - 2000)
          }}
        >
          <i style={{ width: `${(ms / SONG_MS) * 100}%` }} />
        </div>
      </div>

      <aside className={styles.glossCard} key={picked} aria-live="polite">
        <span className={styles.kicker}>点亮的词</span>
        <p className={styles.glossTerm} lang="ja">
          {picked}
        </p>
        <p className={styles.glossReading}>
          <span lang="ja">{g.reading}</span> · {g.kind}
        </p>
        <p className={styles.glossZh}>{g.zh}</p>
        <p className={styles.glossNote}>{g.note}</p>
        <span className={styles.tagWarm}>{g.lesson} 学过</span>
      </aside>
    </div>
  )
}

/* ================================================================== */
/* 4 · 延迟复习 — grade a card, watch it land on the calendar            */
/* ================================================================== */

function ReviewTab() {
  const [placed, setPlaced] = useState<number[]>(() => REVIEW.map(() => 0))
  const [flipped, setFlipped] = useState(false)
  const cur = placed.findIndex((b) => b === 0)
  const done = cur < 0
  const w = REVIEW[done ? 0 : cur]

  const grade = (to: number) => {
    setPlaced((p) => p.map((b, i) => (i === cur ? to : b)))
    setFlipped(false)
  }
  const restart = () => {
    setPlaced(REVIEW.map(() => 0))
    setFlipped(false)
  }

  return (
    <div className={styles.review}>
      <div className={styles.deck}>
        {done ? (
          <div className={styles.deckDone}>
            <Daruma eyes={2} className={styles.deckDaruma} />
            <p className={styles.deckDoneTitle}>今天的复习做完了。</p>
            <p className={styles.resultText}>5 个词都排好了下次见面的时间。忘了的明天再来，不丢人。</p>
            <button type="button" className={styles.btnGhostSm} onClick={restart}>
              <RotateCcw size={14} aria-hidden="true" /> 再来一轮
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              className={styles.flash}
              data-flipped={flipped}
              onClick={() => setFlipped((f) => !f)}
              aria-label={flipped ? '翻回正面' : '翻面看答案'}
              key={w.ja}
            >
              <span className={styles.flashInner}>
                <span className={styles.flashFront}>
                  <b lang="ja">{w.ja}</b>
                  <small>先在心里读出来，再点开</small>
                </span>
                <span className={styles.flashBack}>
                  <b lang="ja">{w.kana}</b>
                  <strong>{w.zh}</strong>
                  <small>
                    <span lang="ja">{w.ex}</span> {w.exZh}
                  </small>
                </span>
              </span>
            </button>
            <div className={styles.grades} data-show={flipped}>
              {GRADES.map((g) => (
                <button key={g.label} type="button" disabled={!flipped} data-to={g.to} onClick={() => grade(g.to)}>
                  {g.label}
                  <span>{BUCKETS[g.to]}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <div className={styles.calendar} aria-label="记忆日历">
        {BUCKETS.map((b, bi) => {
          const items = REVIEW.filter((_, i) => placed[i] === bi)
          return (
            <div key={b} className={styles.bucket} data-today={bi === 0}>
              <p>
                {b}
                <span>{items.length}</span>
              </p>
              <ul>
                {items.map((it) => (
                  <li key={it.ja} lang="ja" data-now={bi === 0 && it.ja === w.ja && !done}>
                    {it.ja}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ================================================================== */
/* Window                                                              */
/* ================================================================== */

const TABS = [
  { id: 'reading', label: '21 天阅读课', icon: BookOpen },
  { id: 'assist', label: '假名脱拐杖', icon: Eye },
  { id: 'song', label: '日歌逐词高亮', icon: Music2 },
  { id: 'review', label: '延迟复习', icon: RotateCcw },
] as const
type TabId = (typeof TABS)[number]['id']

export function DemoWindow() {
  const [tab, setTab] = useState<TabId>('reading')
  return (
    <div className={styles.window}>
      <div className={styles.windowBar}>
        <span className={styles.lights} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <div className={styles.tabs} role="tablist" aria-label="产品能力">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              onClick={(e) => {
                setTab(t.id)
                e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
              }}
            >
              <t.icon size={14} strokeWidth={2.2} aria-hidden="true" />
              {t.label}
            </button>
          ))}
        </div>
        <span className={styles.barEnd} aria-hidden="true">
          演示
        </span>
      </div>
      <div className={styles.windowBody} role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} key={tab}>
        {tab === 'reading' && <ReadingTab />}
        {tab === 'assist' && <AssistTab />}
        {tab === 'song' && <SongTab />}
        {tab === 'review' && <ReviewTab />}
      </div>
    </div>
  )
}
