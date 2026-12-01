import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Captions,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Music2,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Link } from 'react-router-dom'

import inventory from '../../learning-materials/02-course-design/inventory.json'
import { readingCourse, readingCourseVersion, readingStages } from '../data/readingCourse'
import { useCourseStore } from '../store/useCourseStore'
import styles from './LandingPage.module.css'

/* ================================================================== */
/* Real course facts                                                   */
/* ================================================================== */

const WORD_DAY = new Map(inventory.words.map((w) => [w.form, w.first_day]))
const TOTAL_WORDS = inventory.words.length
const TOTAL_DAYS = readingCourse.length

const NAV = [
  { id: 'demo', label: '演示' },
  { id: 'method', label: '方法' },
  { id: 'syllabus', label: '课表' },
  { id: 'faq', label: '常见问题' },
] as const

/* ================================================================== */
/* Hooks                                                               */
/* ================================================================== */

function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el) return
    const items = el.querySelectorAll<HTMLElement>('[data-reveal]')
    if (!('IntersectionObserver' in window)) {
      items.forEach((item) => (item.dataset.shown = 'true'))
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          ;(entry.target as HTMLElement).dataset.shown = 'true'
          io.unobserve(entry.target)
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.04 },
    )
    items.forEach((item) => io.observe(item))
    return () => io.disconnect()
  }, [root])
}

function useCourseCta() {
  const initializeCourse = useCourseStore((s) => s.initialize)
  const courseState = useCourseStore((s) => s.courseState)
  useEffect(() => {
    void initializeCourse()
  }, [initializeCourse])

  const progress = courseState.readingCourse?.version === readingCourseVersion ? courseState.readingCourse : undefined
  const completed = useMemo(
    () => new Set(readingCourse.filter((l) => progress?.lessons[l.day]?.completedAt).map((l) => l.day)),
    [progress],
  )
  const started = Boolean(progress && Object.keys(progress.lessons).length > 0)
  const activeDay = progress?.activeDay ?? 1
  const ctaLabel = completed.size === TOTAL_DAYS ? '回看课程' : started ? `继续第 ${activeDay} 天` : '开始第 1 天'
  return { completed, ctaLabel, ctaTo: `/course/${activeDay}` }
}

/* ================================================================== */
/* Shared bits                                                         */
/* ================================================================== */

function BrandMark() {
  return (
    <span className={styles.brandMark} aria-hidden="true" lang="ja">
      あ
    </span>
  )
}

type Part = string | [base: string, reading: string]

function Ruby({ parts, show = true }: { parts: Part[]; show?: boolean }) {
  return (
    <>
      {parts.map((p, i) =>
        typeof p === 'string' ? (
          <span key={i}>{p}</span>
        ) : (
          <ruby key={i}>
            {p[0]}
            <rt data-on={show}>{p[1]}</rt>
          </ruby>
        ),
      )}
    </>
  )
}

/* ================================================================== */
/* Hero decorations                                                    */
/* ================================================================== */

function FloatCards() {
  return (
    <div className={styles.floats} aria-hidden="true">
      <span className={`${styles.float} ${styles.f1}`} lang="ja">
        あ
      </span>
      <span className={`${styles.float} ${styles.f2}`}>
        <Captions size={22} strokeWidth={1.8} />
      </span>
      <span className={`${styles.float} ${styles.f3}`}>
        <Music2 size={22} strokeWidth={1.8} />
      </span>
      <span className={`${styles.float} ${styles.f4}`} lang="ja">
        読
      </span>
      <span className={`${styles.float} ${styles.f5} ${styles.floatWide}`}>
        <RotateCcw size={14} strokeWidth={2.2} />
        <b>+3 天</b>
      </span>
      <span className={`${styles.float} ${styles.f6}`} lang="ja">
        <ruby>
          漢<rt>かん</rt>
        </ruby>
      </span>
      <i className={`${styles.spark} ${styles.s1}`} />
      <i className={`${styles.spark} ${styles.s2}`} />
      <i className={`${styles.spark} ${styles.s3}`} />
      <i className={`${styles.spark} ${styles.s4}`} />
    </div>
  )
}

/* ================================================================== */
/* Demo tab 1 — 21 天阅读课: active recall on day 12                    */
/* ================================================================== */

const DEMO_DAY = 12
const demoLesson = readingCourse[DEMO_DAY - 1]

const QUIZ = [
  { ja: 'この本を見てもいいです。', answer: '许可', why: 'て形 + もいい：做也可以。' },
  { ja: '今日は学校に行かなくてもいいです。', answer: '不必', why: 'なくてもいい 是“不做也行”，不是禁止。' },
  { ja: 'ここで写真を撮ってはいけません。', answer: '禁止', why: 'てはいけません 整体表示禁止。' },
  { ja: 'ここに入らないでください。', answer: '请求', why: 'ないでください 是请对方不要做，仍是请求。' },
]
const OPTIONS = ['请求', '许可', '禁止', '不必']
const LESSON_STEPS = ['讲解规则', '例句辨认', '主动回忆', '今日复习']

function LessonTab() {
  const [idx, setIdx] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [results, setResults] = useState<{ ok: boolean; ms: number }[]>([])
  const startRef = useRef(0)

  useEffect(() => {
    startRef.current = performance.now()
  }, [idx])

  const done = idx >= QUIZ.length
  const q = QUIZ[Math.min(idx, QUIZ.length - 1)]

  const pick = (option: string) => {
    if (picked) return
    setPicked(option)
    setResults((r) => [...r, { ok: option === q.answer, ms: performance.now() - startRef.current }])
  }
  const next = () => {
    setIdx((i) => i + 1)
    setPicked(null)
  }
  const restart = () => {
    setIdx(0)
    setPicked(null)
    setResults([])
  }

  const correct = results.filter((r) => r.ok).length
  const avg = results.reduce((s, r) => s + r.ms, 0) / Math.max(results.length, 1) / 1000

  return (
    <div className={styles.lesson}>
      <aside className={styles.lessonSide}>
        <span className={styles.tag}>第 {DEMO_DAY} 天</span>
        <p className={styles.lessonTitle}>{demoLesson.title}</p>
        <ol className={styles.steps}>
          {LESSON_STEPS.map((s, i) => (
            <li key={s} data-state={i < 2 ? 'done' : i === 2 ? 'now' : 'todo'}>
              <span className={styles.stepDot}>{i < 2 ? <Check size={12} strokeWidth={3} /> : i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
        <p className={styles.lessonMeta}>
          新词 {demoLesson.words.length} 个 · 复习 {demoLesson.review.length} 个 · 60 分钟以内
        </p>
      </aside>

      <div className={styles.lessonMain}>
        {done ? (
          <div className={styles.summary}>
            <p className={styles.kicker}>本组结果</p>
            <div className={styles.summaryRow}>
              <div>
                <strong>
                  {correct}/{QUIZ.length}
                </strong>
                <span>答对</span>
              </div>
              <div>
                <strong>{avg.toFixed(1)}s</strong>
                <span>平均用时</span>
              </div>
              <div>
                <strong>3 天后</strong>
                <span>再考一次</span>
              </div>
            </div>
            <p className={styles.note}>只看过不算会。答对、用了多久都记下来，隔几天还能答对才算掌握。</p>
            <button type="button" className={styles.ghostBtn} onClick={restart}>
              <RotateCcw size={15} aria-hidden="true" /> 再做一遍
            </button>
          </div>
        ) : (
          <>
            <div className={styles.quizHead}>
              <span className={styles.kicker}>
                主动回忆 {idx + 1}/{QUIZ.length}
              </span>
              <span className={styles.dots} aria-hidden="true">
                {QUIZ.map((_, i) => (
                  <i key={i} data-state={i < idx ? 'done' : i === idx ? 'now' : 'todo'} />
                ))}
              </span>
            </div>
            <p className={styles.quizAsk}>这句话表示请求、许可、禁止，还是不必？</p>
            <p className={styles.quizJa} lang="ja" key={idx}>
              {q.ja}
            </p>
            <div className={styles.options} role="group" aria-label="选项">
              {OPTIONS.map((o) => (
                <button
                  key={o}
                  type="button"
                  disabled={picked !== null}
                  data-state={!picked ? 'idle' : o === q.answer ? 'right' : o === picked ? 'wrong' : 'off'}
                  onClick={() => pick(o)}
                >
                  {o}
                </button>
              ))}
            </div>
            <div className={styles.feedback} data-show={picked !== null} aria-live="polite">
              {picked && (
                <>
                  <p>
                    <b data-ok={picked === q.answer}>{picked === q.answer ? '答对了' : `是「${q.answer}」`}</b>
                    {q.why}
                  </p>
                  <button type="button" className={styles.darkBtnSm} onClick={next}>
                    {idx === QUIZ.length - 1 ? '看结果' : '下一题'} <ArrowRight size={14} aria-hidden="true" />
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
/* Demo tab 2 — 假名脱拐杖                                              */
/* ================================================================== */

interface AssistToken {
  parts: Part[]
  ro: string
}

const ASSIST: { tokens: AssistToken[]; zh: string; source: string }[] = [
  {
    tokens: [
      { parts: [['部屋', 'へや']], ro: 'heya' },
      { parts: ['の'], ro: 'no' },
      { parts: [['中', 'なか']], ro: 'naka' },
      { parts: ['で'], ro: 'de' },
      { parts: ['ご', ['飯', 'はん']], ro: 'gohan' },
      { parts: ['を'], ro: 'o' },
      { parts: [['食', 'た'], 'べては'], ro: 'tabete wa' },
      { parts: ['いけません。'], ro: 'ikemasen' },
    ],
    zh: '房间里不能吃东西。',
    source: '第 21 天 · 通知',
  },
  {
    tokens: [
      { parts: ['まだ'], ro: 'mada' },
      { parts: [['知', 'し'], 'らない'], ro: 'shiranai' },
      { parts: [['道', 'みち']], ro: 'michi' },
      { parts: ['でも'], ro: 'demo' },
      { parts: ['いい。'], ro: 'ii' },
    ],
    zh: '即使是不熟悉的路，也没关系。',
    source: '原创歌曲《朝のひかり》',
  },
  {
    tokens: [
      { parts: [['入口', 'いりぐち']], ro: 'iriguchi' },
      { parts: ['で'], ro: 'de' },
      { parts: [['名前', 'なまえ']], ro: 'namae' },
      { parts: ['を'], ro: 'o' },
      { parts: [['書', 'か'], 'いて'], ro: 'kaite' },
      { parts: ['ください。'], ro: 'kudasai' },
    ],
    zh: '请在入口处写下名字。',
    source: '第 21 天 · 通知',
  },
]

const LEVELS = ['全部辅助', '关掉罗马音', '关掉中文', '裸读']

function AssistTab() {
  const [level, setLevel] = useState(1)
  const [idx, setIdx] = useState(0)
  const [peek, setPeek] = useState(false)
  const s = ASSIST[idx]
  const eff = peek ? 0 : level
  const go = (d: number) => setIdx((v) => (v + d + ASSIST.length) % ASSIST.length)

  return (
    <div className={styles.assist}>
      <div className={styles.panelTop}>
        <span className={styles.kicker}>{s.source}</span>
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

      <div className={styles.assistBar}>
        <div className={styles.segment} role="radiogroup" aria-label="辅助程度">
          <i style={{ '--l': level } as CSSProperties} aria-hidden="true" />
          {LEVELS.map((l, k) => (
            <button key={l} type="button" role="radio" aria-checked={level === k} onClick={() => setLevel(k)}>
              {l}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={styles.peek}
          disabled={level === 0}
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
      <p className={styles.note}>罗马音只在最初几天出现，之后假名和中文也会按你的进度一层层退场。</p>
    </div>
  )
}

/* ================================================================== */
/* Demo tab 3 — 日歌逐词高亮                                            */
/* ================================================================== */

interface Gloss {
  reading: string
  kind: string
  zh: string
  note: string
  day?: number
}

const GLOSS: Record<string, Gloss> = {
  朝: { reading: 'あさ', kind: '名词', zh: '早晨', note: 'が 标出主语：朝のひかりが——清晨的光。', day: WORD_DAY.get('朝') },
  言う: { reading: 'いう', kind: '动词', zh: '说', note: '「〜と言う」：说“……”。と 引出说话的内容。', day: WORD_DAY.get('言う') },
  でもいい: { reading: 'でもいい', kind: '表达', zh: '即使……也可以', note: '降低压力的说法：ゆっくりでもいいです。慢一点也没关系。' },
  歩けば: { reading: 'あるけば', kind: '条件形', zh: '只要走……', note: '动词 ば 形表示“如果……就……”。君と歩けば：只要和你一起走。' },
  行こう: { reading: 'いこう', kind: '意向形', zh: '走吧', note: '意向形用来邀请或表决心：一緒に行こう。', day: WORD_DAY.get('行く') },
  なろう: { reading: 'なろう', kind: '意向形', zh: '变得……吧', note: '好きになる 是“喜欢上”，なろう：试着喜欢上吧。' },
}

const LYRICS = [
  { start: 0, end: 5200, ja: '朝のひかりが 窓をたたく', zh: '清晨的光轻轻敲着窗', terms: ['朝'] },
  { start: 5200, end: 10400, ja: '小さな声で おはようと言う', zh: '我用小小的声音说早安', terms: ['言う'] },
  { start: 10400, end: 15800, ja: 'まだ知らない 道でもいい', zh: '即使是不熟悉的路也没关系', terms: ['でもいい'] },
  { start: 15800, end: 21400, ja: '君と歩けば こわくない', zh: '只要和你一起走，我就不害怕', terms: ['歩けば'] },
  { start: 21400, end: 27000, ja: 'ゆっくりでも 前へ行こう', zh: '就算慢一点，也向前走吧', terms: ['行こう'] },
  { start: 27000, end: 33000, ja: '今日のぼくを 好きになろう', zh: '试着喜欢今天的自己吧', terms: ['なろう'] },
]
const SONG_MS = 33000

function splitTerms(ja: string, terms: string[]) {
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

function SongTab() {
  const [ms, setMs] = useState(11800)
  const [playing, setPlaying] = useState(false)
  const [picked, setPicked] = useState('でもいい')
  const last = useRef(0)
  const segs = useMemo(() => LYRICS.map((l) => splitTerms(l.ja, l.terms)), [])

  useEffect(() => {
    if (!playing) return
    let raf = 0
    last.current = performance.now()
    const loop = (now: number) => {
      const dt = now - last.current
      last.current = now
      setMs((v) => (v + dt) % SONG_MS)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  const active = LYRICS.findIndex((l) => ms >= l.start && ms < l.end)
  const shown = [active - 1, active, active + 1].filter((i) => i >= 0 && i < LYRICS.length)
  const g = GLOSS[picked]

  return (
    <div className={styles.song}>
      <div className={styles.songMain}>
        <div className={styles.songHead}>
          <span className={styles.cover} aria-hidden="true" lang="ja">
            朝
          </span>
          <div>
            <p className={styles.songTitle} lang="ja">
              朝のひかり
            </p>
            <p className={styles.songSub}>课程原创学习曲 · N5</p>
          </div>
          <button
            type="button"
            className={styles.playBtn}
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? '暂停' : '播放'}
          >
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
                  onClick={() => setMs(line.start + 1)}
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
            setMs(((e.clientX - r.left) / r.width) * SONG_MS)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') setMs((v) => Math.min(SONG_MS - 1, v + 2000))
            if (e.key === 'ArrowLeft') setMs((v) => Math.max(0, v - 2000))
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
        <p className={styles.glossReading} lang="ja">
          {g.reading} · {g.kind}
        </p>
        <p className={styles.glossZh}>{g.zh}</p>
        <p className={styles.note}>{g.note}</p>
        {g.day && <span className={styles.tagWarm}>第 {g.day} 天学过</span>}
      </aside>
    </div>
  )
}

/* ================================================================== */
/* Demo tab 4 — 延迟复习                                                */
/* ================================================================== */

const REVIEW_DAY = 6
const REVIEW_CARDS = readingCourse[REVIEW_DAY - 1].review
  .filter((w) => w.form !== w.reading && /\p{Script=Han}/u.test(w.form))
  .slice(0, 5)
  .map((w) => ({ ...w, gloss: w.gloss.split(/[；;。]/)[0] }))

function ReviewTab() {
  const [idx, setIdx] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [log, setLog] = useState<{ form: string; next: string }[]>([])
  const done = idx >= REVIEW_CARDS.length
  const w = REVIEW_CARDS[Math.min(idx, REVIEW_CARDS.length - 1)]
  const nextRecall = w.recall_days.find((d) => d > REVIEW_DAY)

  const grade = (remembered: boolean) => {
    const next = remembered ? (nextRecall ? `第 ${nextRecall} 天` : '已掌握') : '明天'
    setLog((l) => [...l, { form: w.form, next }])
    setFlipped(false)
    setIdx((i) => i + 1)
  }
  const restart = () => {
    setIdx(0)
    setFlipped(false)
    setLog([])
  }

  return (
    <div className={styles.review}>
      <div className={styles.reviewMain}>
        <div className={styles.panelTop}>
          <span className={styles.kicker}>
            第 {REVIEW_DAY} 天 · 今日复习 {Math.min(idx + 1, REVIEW_CARDS.length)}/{REVIEW_CARDS.length}
          </span>
          <span className={styles.dots} aria-hidden="true">
            {REVIEW_CARDS.map((_, i) => (
              <i key={i} data-state={i < idx ? 'done' : i === idx ? 'now' : 'todo'} />
            ))}
          </span>
        </div>

        {done ? (
          <div className={styles.reviewDone}>
            <p className={styles.reviewDoneTitle}>今天的复习做完了。</p>
            <p className={styles.note}>记得的词会在下一个间隔再出现，忘了的明天再来——直到隔一周还能想起来。</p>
            <button type="button" className={styles.ghostBtn} onClick={restart}>
              <RotateCcw size={15} aria-hidden="true" /> 再来一轮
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
              key={w.form}
            >
              <span className={styles.flashInner}>
                <span className={styles.flashFront}>
                  <b lang="ja">{w.form}</b>
                  <small>先想读音和意思，再点开</small>
                </span>
                <span className={styles.flashBack}>
                  <b lang="ja">{w.reading}</b>
                  <span>{w.gloss}</span>
                  <small>第 {w.first_day} 天学过</small>
                </span>
              </span>
            </button>
            <div className={styles.gradeRow} data-show={flipped}>
              <button type="button" className={styles.ghostBtn} disabled={!flipped} onClick={() => grade(false)}>
                忘了
              </button>
              <button type="button" className={styles.darkBtnSm} disabled={!flipped} onClick={() => grade(true)}>
                记得 <Check size={14} aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </div>

      <aside className={styles.timeline}>
        <span className={styles.kicker}>
          复习节奏 · <span lang="ja">{w.form}</span>
        </span>
        <ol className={styles.curve}>
          {[
            { d: w.first_day, t: '第一次学' },
            ...w.recall_days.map((d, i) => ({ d, t: ['隔 1 天', '隔 3 天', '隔 7 天'][i] ?? '再复习' })),
          ].map((x, i) => (
            <li key={x.d} data-now={i > 0 && x.d === REVIEW_DAY} data-past={x.d < REVIEW_DAY}>
              <i />
              <b>第 {x.d} 天</b>
              <span>{x.t}</span>
            </li>
          ))}
        </ol>
        {log.length > 0 && (
          <ul className={styles.log}>
            {log.slice(-3).map((l) => (
              <li key={l.form}>
                <span lang="ja">{l.form}</span>
                <span>下次：{l.next}</span>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  )
}

/* ================================================================== */
/* Demo window                                                         */
/* ================================================================== */

const TABS = [
  { id: 'lesson', label: '21 天阅读课', icon: BookOpen },
  { id: 'assist', label: '假名脱拐杖', icon: Eye },
  { id: 'song', label: '日歌逐词高亮', icon: Music2 },
  { id: 'review', label: '延迟复习', icon: RotateCcw },
] as const
type TabId = (typeof TABS)[number]['id']

function DemoWindow() {
  const [tab, setTab] = useState<TabId>('lesson')
  return (
    <div className={styles.window}>
      <div className={styles.windowBar}>
        <span className={styles.lights} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className={styles.windowTitle}>happy-japanese · 课程预览</span>
        <span className={styles.lights} aria-hidden="true" data-ghost />
      </div>
      <div className={styles.tabsRow}>
        <div className={styles.tabs} role="tablist" aria-label="产品能力">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              onClick={() => setTab(t.id)}
            >
              <t.icon size={14} strokeWidth={2.2} aria-hidden="true" />
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.windowBody} role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} key={tab}>
        {tab === 'lesson' && <LessonTab />}
        {tab === 'assist' && <AssistTab />}
        {tab === 'song' && <SongTab />}
        {tab === 'review' && <ReviewTab />}
      </div>
    </div>
  )
}

/* ================================================================== */
/* Method — the loop                                                   */
/* ================================================================== */

const LOOP = [
  { title: '理解', text: '每条规则先配中文讲解和例句，把“为什么这样说”讲明白，再往下走。', chip: '讲解 · 例句' },
  { title: '辨认', text: '在真实句子里把刚学的词和语法认出来：通知、留言、对话，不是孤立的单词表。', chip: '语境中辨认' },
  { title: '脱拐杖回忆', text: '罗马音、假名、中文逐层关掉，遮住答案先自己想。答对与否、用了多久都会记下。', chip: '主动回忆' },
  { title: '延迟复习', text: '学过的词在第 1、3、7 天后自动回到复习队列。隔一段时间还能答对，才算掌握。', chip: '1 · 3 · 7 天' },
]

/* ================================================================== */
/* Dark showcase — sentence breakdown                                   */
/* ================================================================== */

interface Piece {
  t: string
  rb?: string
  rt?: string
  form?: string
  zh?: string
  role?: string
  gram?: { day: number; label: string }
}

const BREAKDOWN: Piece[] = [
  { t: '部屋', rt: 'へや', zh: '房间', role: '名词' },
  { t: 'の', zh: '……的', role: '助词' },
  { t: '中', rt: 'なか', zh: '里面', role: '名词' },
  { t: 'で', zh: '在（动作发生的场所）', role: '助词' },
  { t: 'ご飯', rb: '飯', rt: 'はん', zh: '饭', role: '名词' },
  { t: 'を', zh: '标出动作的对象', role: '助词' },
  { t: '食べて', rb: '食', rt: 'た', form: '食べる', zh: '吃', role: '动词 · て形' },
  { t: 'はいけません', zh: '不可以……', role: '语法', gram: { day: 12, label: '禁止' } },
  { t: '。' },
]

function PieceText({ piece, kana }: { piece: Piece; kana: boolean }) {
  if (!piece.rt) return <>{piece.t}</>
  const base = piece.rb ?? piece.t
  const at = piece.t.indexOf(base)
  return (
    <>
      {piece.t.slice(0, at)}
      <ruby>
        {base}
        <rt data-on={kana}>{piece.rt}</rt>
      </ruby>
      {piece.t.slice(at + base.length)}
    </>
  )
}

function Breakdown() {
  const [sel, setSel] = useState(7)
  const [kana, setKana] = useState(true)
  const p = BREAKDOWN[sel]
  const day = p.gram?.day ?? WORD_DAY.get(p.form ?? p.t)
  return (
    <div className={styles.dark}>
      <div className={styles.darkMain}>
        <div className={styles.darkTop}>
          <span className={styles.darkTag}>第 21 天 · 你会读懂的一句</span>
          <button type="button" className={styles.darkToggle} aria-pressed={kana} onClick={() => setKana((k) => !k)}>
            假名
          </button>
        </div>
        <p className={styles.darkJa} lang="ja">
          {BREAKDOWN.map((piece, i) =>
            piece.zh ? (
              <button key={i} type="button" data-on={sel === i} data-gram={Boolean(piece.gram)} onClick={() => setSel(i)}>
                <PieceText piece={piece} kana={kana} />
              </button>
            ) : (
              <span key={i}>{piece.t}</span>
            ),
          )}
        </p>
        <p className={styles.darkZh}>房间里不能吃东西。</p>
      </div>
      <div className={styles.darkInfo} key={sel} aria-live="polite">
        <span className={styles.darkRole}>{p.role}</span>
        <p className={styles.darkWord} lang="ja">
          {p.form ?? p.t}
        </p>
        <p className={styles.darkMeaning}>{p.zh}</p>
        <p className={styles.darkDay}>
          {day ? `第 ${day} 天学过${p.gram ? ` · ${p.gram.label}` : ''}` : '第 1–3 天起反复出现'}
        </p>
      </div>
    </div>
  )
}

/* ================================================================== */
/* FAQ                                                                 */
/* ================================================================== */

const FAQ = [
  {
    q: '完全零基础，可以直接开始吗？',
    a: '可以。第 1 天从把平假名认成词开始，前三天把平假名、片假名、浊音和长音建立起来，之后才进入句子。',
  },
  {
    q: '21 天学完，能到什么程度？',
    a: '能借助学过的词，独立读懂简短的留言、通知、对话和短篇故事，并自己核对读到的信息。这是一个扎实的阅读起点，不是 N1。',
  },
  {
    q: '每天要花多长时间？',
    a: '每课开头写明各环节的时间上限，加起来 60 分钟，复习和休息都包含在内，不另加课外任务。',
  },
  {
    q: '需要下载或注册吗？',
    a: '不需要。打开浏览器就能学，进度默认保存在本机；登录后可以在其他设备上恢复。',
  },
  {
    q: '歌曲和动画切片是做什么用的？',
    a: '给学过的词和语法找真实语境。它们会标出对应课次，用来复习主课程，而不是另一条平行的学习线。',
  },
]

function Faq() {
  const [open, setOpen] = useState(0)
  return (
    <div className={styles.faqList}>
      {FAQ.map((f, i) => (
        <div key={f.q} className={styles.faqItem} data-open={open === i}>
          <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
            <span>{f.q}</span>
            <Plus size={18} aria-hidden="true" />
          </button>
          <div className={styles.faqBody}>
            <p>{f.a}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

/* ================================================================== */
/* Page                                                                */
/* ================================================================== */

const GITHUB = 'https://github.com/1930850328/Happy-Japanese'

export function LandingPage() {
  const pageRef = useRef<HTMLDivElement | null>(null)
  useReveal(pageRef)
  const { completed, ctaLabel, ctaTo } = useCourseCta()

  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    const prevColor = meta?.content
    const prevTitle = document.title
    const root = document.documentElement
    const prevBg = root.style.backgroundColor
    if (meta) meta.content = '#ffffff'
    root.style.backgroundColor = '#ffffff'
    document.title = 'Happy Japanese · 21 天零基础日语阅读课'
    return () => {
      if (meta && prevColor) meta.content = prevColor
      root.style.backgroundColor = prevBg
      document.title = prevTitle
    }
  }, [])

  return (
    <div className={styles.page} ref={pageRef}>
      <header className={styles.nav} data-scrolled={scrolled}>
        <div className={styles.navInner}>
          <a href="#top" className={styles.brand} aria-label="Happy Japanese 回到顶部">
            <BrandMark />
            Happy Japanese
          </a>
          <nav className={styles.navLinks} aria-label="页面导航">
            {NAV.map((n) => (
              <a key={n.id} href={`#${n.id}`}>
                {n.label}
              </a>
            ))}
          </nav>
          <div className={styles.navRight}>
            <a className={styles.navGh} href={GITHUB} target="_blank" rel="noreferrer">
              GitHub
            </a>
            <Link to={ctaTo} className={styles.navCta}>
              {ctaLabel}
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className={styles.hero} aria-labelledby="hero-title">
          <FloatCards />
          <div className={styles.heroInner}>
            <a href="#syllabus" className={styles.pill}>
              <b>21 天</b>
              零基础阅读课已全部开放
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
            <h1 id="hero-title" className={styles.title}>
              <span>从五十音开始，</span>
              <span className={styles.titleWarm}>21 天读懂日语。</span>
            </h1>
            <p className={styles.lead}>
              每天一节课、一小时以内：先讲明白，再自己想出来，快忘时再复习。第 21 天，你能独立读懂日文通知、留言和短篇故事。
            </p>
            <div className={styles.ctas}>
              <Link to={ctaTo} className={styles.btnDark}>
                {ctaLabel}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <a href="#demo" className={styles.btnLight}>
                先试一试
              </a>
            </div>
            <p className={styles.meta}>
              <span>无需下载</span>
              <span>无需注册</span>
              <span>手机和电脑都能学</span>
              <span>每课 60 分钟以内</span>
            </p>
          </div>
        </section>

        {/* Demo */}
        <section id="demo" className={`${styles.section} ${styles.gray}`} aria-labelledby="demo-title">
          <div className={styles.head} data-reveal>
            <span className={styles.eyebrow}>产品演示</span>
            <h2 id="demo-title" className={styles.h2}>
              不用注册，先在这里学一句。
            </h2>
            <p className={styles.sub}>下面四个都是课程里的真实内容和交互，点一点就知道每天在学什么。</p>
          </div>
          <div className={styles.windowWrap} data-reveal>
            <DemoWindow />
          </div>
          <dl className={styles.facts} data-reveal>
            <div>
              <dt>课程</dt>
              <dd>
                {TOTAL_DAYS}
                <small>天</small>
              </dd>
            </div>
            <div>
              <dt>核心词汇</dt>
              <dd>
                {TOTAL_WORDS}
                <small>个</small>
              </dd>
            </div>
            <div>
              <dt>每课</dt>
              <dd>
                60
                <small>分钟以内</small>
              </dd>
            </div>
            <div>
              <dt>复习间隔</dt>
              <dd>
                1·3·7
                <small>天</small>
              </dd>
            </div>
          </dl>
        </section>

        {/* Method */}
        <section id="method" className={styles.section} aria-labelledby="method-title">
          <div className={styles.head} data-reveal>
            <span className={styles.eyebrow}>学习方法</span>
            <h2 id="method-title" className={styles.h2}>
              每一课，都走完这四步。
            </h2>
            <p className={styles.sub}>只看过不算会。进度只来自你答对的题，和隔几天还能答对的题。</p>
          </div>
          <ol className={styles.loop}>
            {LOOP.map((s, i) => (
              <li key={s.title} className={styles.card} data-reveal style={{ '--d': `${i * 70}ms` } as CSSProperties}>
                <span className={styles.loopNum}>
                  <b>0{i + 1}</b> / 0{LOOP.length}
                </span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
                <span className={styles.chip}>{s.chip}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* Dark showcase */}
        <section className={`${styles.section} ${styles.gray}`} aria-labelledby="dark-title">
          <div className={styles.head} data-reveal>
            <span className={styles.eyebrow}>逐词拆开</span>
            <h2 id="dark-title" className={styles.h2}>
              每个词，都知道是哪天学的。
            </h2>
            <p className={styles.sub}>点句子里的任意一块，看它的意思、词性，以及你在第几天学过它。</p>
          </div>
          <div className={styles.darkWrap} data-reveal>
            <Breakdown />
          </div>
        </section>

        {/* Syllabus */}
        <section id="syllabus" className={styles.section} aria-labelledby="syllabus-title">
          <div className={styles.head} data-reveal>
            <span className={styles.eyebrow}>21 天课表</span>
            <h2 id="syllabus-title" className={styles.h2}>
              四个阶段，从认字到读完一篇。
            </h2>
          </div>
          <div className={styles.stages}>
            {readingStages.map((st, i) => (
              <article key={st.from} className={styles.card} data-reveal style={{ '--d': `${i * 70}ms` } as CSSProperties}>
                <div className={styles.stageTop}>
                  <span className={styles.stageMark} lang="ja">
                    {st.mark}
                  </span>
                  <span className={styles.tag}>
                    第 {st.from}–{st.to} 天
                  </span>
                </div>
                <h3>{st.title}</h3>
                <p>{st.description}</p>
                <ul className={styles.days}>
                  {readingCourse
                    .filter((l) => l.day >= st.from && l.day <= st.to)
                    .map((l) => (
                      <li key={l.day}>
                        <Link
                          to={`/course/${l.day}`}
                          data-done={completed.has(l.day)}
                          title={`第 ${l.day} 天：${l.title}`}
                          aria-label={`第 ${l.day} 天：${l.title}${completed.has(l.day) ? '（已完成）' : ''}`}
                        >
                          {completed.has(l.day) ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : null}
                          {l.day}
                        </Link>
                      </li>
                    ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className={`${styles.section} ${styles.gray}`} aria-labelledby="faq-title">
          <div className={styles.faqGrid}>
            <div className={styles.headLeft} data-reveal>
              <span className={styles.eyebrow}>常见问题</span>
              <h2 id="faq-title" className={styles.h2}>
                开始之前。
              </h2>
              <p className={styles.sub}>
                还有别的问题？欢迎在{' '}
                <a href={GITHUB} target="_blank" rel="noreferrer">
                  GitHub
                </a>{' '}
                上提 issue。
              </p>
            </div>
            <div data-reveal>
              <Faq />
            </div>
          </div>
        </section>

        {/* Final */}
        <section className={`${styles.section} ${styles.final}`} aria-labelledby="final-title">
          <div className={styles.head} data-reveal>
            <h2 id="final-title" className={styles.finalTitle}>
              今天，<span>从第 1 天开始。</span>
            </h2>
            <p className={styles.sub}>一节课，一小时以内。明天会有复习在等你。</p>
            <div className={styles.ctas}>
              <Link to={ctaTo} className={styles.btnDark}>
                {ctaLabel}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link to="/course" className={styles.btnLight}>
                查看全部课程
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <a href="#top" className={styles.brand}>
            <BrandMark />
            Happy Japanese
          </a>
          <nav aria-label="站点链接">
            <Link to="/course">课程</Link>
            <Link to="/review">复习</Link>
            <Link to="/songs">歌曲</Link>
            <Link to="/immersive">短视频</Link>
            <a href={GITHUB} target="_blank" rel="noreferrer">
              GitHub
            </a>
          </nav>
          <p>© 2026 Happy Japanese</p>
        </div>
      </footer>
    </div>
  )
}
