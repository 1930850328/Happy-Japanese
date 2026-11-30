import '@fontsource/noto-serif-sc/600.css'
import '@fontsource/noto-serif-sc/900.css'
import '@fontsource/noto-serif-jp/600.css'

import { ArrowRight, ArrowUpRight, Check, Plus, RotateCcw, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'

import inventory from '../../learning-materials/02-course-design/inventory.json'
import { readingCourse, readingCourseVersion, readingStages } from '../data/readingCourse'
import { useCourseStore } from '../store/useCourseStore'
import styles from './LandingPage.module.css'

/* ================================================================== */
/* Course facts — read from the real curriculum                        */
/* ================================================================== */

const WORD_DAY = new Map(inventory.words.map((w) => [w.form, w.first_day]))
const TOTAL_WORDS = inventory.words.length
const TOTAL_DAYS = readingCourse.length
const DEMO_DAY = 12
const demoLesson = readingCourse[DEMO_DAY - 1]
const stageOfDay = (day: number) => readingStages.findIndex((s) => day >= s.from && day <= s.to)

const NAV = [
  { id: 'demo', label: '体验' },
  { id: 'method', label: '方法' },
  { id: 'syllabus', label: '课表' },
  { id: 'faq', label: '常见问题' },
] as const
const NAV_IDS = NAV.map((n) => n.id)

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
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    )
    items.forEach((item) => io.observe(item))
    return () => io.disconnect()
  }, [root])
}

function useActiveSection(ids: readonly string[]) {
  const [active, setActive] = useState('')
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id)
      },
      { rootMargin: '-40% 0px -55% 0px' },
    )
    ids.forEach((id) => {
      const el = document.getElementById(id)
      if (el) io.observe(el)
    })
    return () => io.disconnect()
  }, [ids])
  return active
}

/* ================================================================== */
/* Shared bits                                                         */
/* ================================================================== */

function BrandMark() {
  return (
    <svg viewBox="0 0 28 28" className={styles.brandMark} aria-hidden="true">
      <rect width="28" height="28" rx="8" className={styles.brandMarkBg} />
      <circle cx="20" cy="8" r="2.6" className={styles.brandMarkDot} />
      <text x="13" y="20.5" textAnchor="middle" className={styles.brandMarkGlyph}>
        あ
      </text>
    </svg>
  )
}

interface Tok {
  t: string
  rb?: string
  rt?: string
  form?: string
  g?: string
  gram?: { day: number; label: string }
}

function Ruby({ tok, show }: { tok: Tok; show: boolean }) {
  if (!tok.rt) return <>{tok.t}</>
  const base = tok.rb ?? tok.t
  return (
    <>
      <ruby>
        {base}
        <rt data-show={show}>{tok.rt}</rt>
      </ruby>
      {tok.t.slice(base.length)}
    </>
  )
}

/* ================================================================== */
/* Product window (hero visual)                                        */
/* ================================================================== */

const TABS = [
  { id: 'recall', label: '回忆' },
  { id: 'rule', label: '讲解' },
  { id: 'review', label: '复习' },
] as const
type TabId = (typeof TABS)[number]['id']

const RULES = [
  { kind: '请求', form: 'て形＋ください', pre: 'ここに', hit: '座ってください', post: '。', zh: '请坐这里。' },
  { kind: '许可', form: 'て形＋もいい', pre: 'この本を', hit: '見てもいい', post: 'です。', zh: '可以看这本书。' },
  { kind: '禁止', form: 'て形＋はいけません', pre: 'ここで写真を', hit: '見せてはいけません', post: '。', zh: '这里不可以展示照片。' },
  { kind: '不必', form: 'なくてもいい', pre: '今日は学校に', hit: '行かなくてもいい', post: 'です。', zh: '今天不必去学校。' },
]

function RulePanel() {
  const [active, setActive] = useState(2)
  return (
    <div className={styles.panel}>
      <p className={styles.panelKicker}>第 {DEMO_DAY} 天 · 讲解</p>
      <h4 className={styles.panelTitle}>请求、许可、禁止和不必</h4>
      <div className={styles.rules}>
        {RULES.map((r, i) => (
          <button
            key={r.kind}
            type="button"
            className={styles.rule}
            data-active={active === i}
            onClick={() => setActive(i)}
            onMouseEnter={() => setActive(i)}
          >
            <span className={styles.ruleKind}>{r.kind}</span>
            <span className={styles.ruleJa} lang="ja">
              {r.pre}
              <mark>{r.hit}</mark>
              {r.post}
            </span>
            <span className={styles.ruleZh}>{r.zh}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

const QUIZ = [
  { ja: 'この本を見てもいいです。', answer: '许可', why: 'て形＋もいい：做也可以。' },
  { ja: '今日は学校に行かなくてもいいです。', answer: '不必', why: 'なくてもいい 是「不做也行」，不是禁止。' },
  { ja: 'ここで写真を見せてはいけません。', answer: '禁止', why: 'てはいけません 整体表示禁止。' },
  { ja: 'ここに入らないでください。', answer: '请求', why: 'ないでください 是请对方不要做，仍是请求。' },
]
const OPTIONS = ['请求', '许可', '禁止', '不必']

function RecallPanel() {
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

  if (done) {
    const correct = results.filter((r) => r.ok).length
    const avg = results.reduce((s, r) => s + r.ms, 0) / Math.max(results.length, 1) / 1000
    return (
      <div className={`${styles.panel} ${styles.summary}`}>
        <p className={styles.panelKicker}>本组结果</p>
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
        <p className={styles.summaryNote}>正确率、用时和隔几天后的回忆，一起决定这条语法算不算掌握。</p>
        <button
          type="button"
          className={styles.textBtn}
          onClick={() => {
            setPicked(null)
            setResults([])
            setIdx(0)
          }}
        >
          <RotateCcw size={14} aria-hidden="true" /> 再做一遍
        </button>
      </div>
    )
  }

  return (
    <div className={styles.panel}>
      <div className={styles.quizHead}>
        <p className={styles.panelKicker}>
          第 {DEMO_DAY} 天 · 主动回忆 {idx + 1}/{QUIZ.length}
        </p>
        <div className={styles.quizDots} aria-hidden="true">
          {QUIZ.map((_, i) => (
            <i key={i} data-state={i < results.length ? (results[i].ok ? 'ok' : 'bad') : i === idx ? 'now' : ''} />
          ))}
        </div>
      </div>
      <p className={styles.quizAsk}>这句话表示请求、许可、禁止，还是不必？</p>
      <p className={styles.quizJa} lang="ja">
        {q.ja}
      </p>
      <div className={styles.options}>
        {OPTIONS.map((o) => {
          const state = !picked ? '' : o === q.answer ? 'right' : o === picked ? 'wrong' : 'dim'
          return (
            <button key={o} type="button" data-state={state} disabled={Boolean(picked)} onClick={() => pick(o)}>
              {o}
              {state === 'right' && <Check size={15} aria-hidden="true" />}
              {state === 'wrong' && <X size={15} aria-hidden="true" />}
            </button>
          )
        })}
      </div>
      <div className={styles.feedback} data-show={Boolean(picked)} aria-live="polite">
        {picked && (
          <>
            <p>
              <b>{picked === q.answer ? '答对了。' : `应该是「${q.answer}」。`}</b>
              {q.why}
            </p>
            <button
              type="button"
              className={styles.darkBtnSm}
              onClick={() => {
                setPicked(null)
                setIdx((i) => i + 1)
              }}
            >
              {idx === QUIZ.length - 1 ? '看结果' : '下一题'} <ArrowRight size={14} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function ReviewPanel() {
  const words = useMemo(() => demoLesson.review.slice(0, 6), [])
  const [state, setState] = useState<Record<string, 'shown' | 'ok' | 'again'>>({})
  return (
    <div className={styles.panel}>
      <p className={styles.panelKicker}>第 {DEMO_DAY} 天 · 到期复习</p>
      <h4 className={styles.panelTitle}>今天该回想的 {demoLesson.review.length} 个词</h4>
      <ul className={styles.review}>
        {words.map((w) => {
          const s = state[w.form]
          return (
            <li key={w.form} data-state={s ?? ''}>
              <span className={styles.reviewForm} lang="ja">
                {w.form}
              </span>
              <span className={styles.reviewMeta}>第 {w.first_day} 天学</span>
              {s ? (
                <span className={styles.reviewGloss}>
                  <em lang="ja">{w.reading}</em>
                  {w.gloss.split(/[；，]/)[0]}
                </span>
              ) : (
                <button type="button" className={styles.reveal} onClick={() => setState((o) => ({ ...o, [w.form]: 'shown' }))}>
                  想好了，核对
                </button>
              )}
              {s === 'shown' ? (
                <span className={styles.marks}>
                  <button type="button" aria-label={`记得 ${w.form}`} onClick={() => setState((o) => ({ ...o, [w.form]: 'ok' }))}>
                    <Check size={14} aria-hidden="true" />
                  </button>
                  <button type="button" aria-label={`没想起 ${w.form}`} onClick={() => setState((o) => ({ ...o, [w.form]: 'again' }))}>
                    <X size={14} aria-hidden="true" />
                  </button>
                </span>
              ) : s ? (
                <span className={styles.markResult} data-kind={s}>
                  {s === 'ok' ? '记得' : '明天再来'}
                </span>
              ) : (
                <span />
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function ProductWindow({ completed }: { completed: Set<number> }) {
  const [tab, setTab] = useState<TabId>('recall')
  const days = readingCourse.slice(DEMO_DAY - 3, DEMO_DAY + 2)
  return (
    <div className={styles.window}>
      <div className={styles.windowBar}>
        <span className={styles.lights} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className={styles.address}>happy-japanese · 第 {DEMO_DAY} 天</span>
        <span />
      </div>
      <div className={styles.windowBody}>
        <aside className={styles.sidebar}>
          <p className={styles.sideStage}>{readingStages[stageOfDay(DEMO_DAY)].title}</p>
          <ol>
            {days.map((l) => {
              const state = l.day < DEMO_DAY || completed.has(l.day) ? 'done' : l.day === DEMO_DAY ? 'now' : ''
              return (
                <li key={l.day} data-state={state}>
                  <span className={styles.sideNum}>{state === 'done' ? <Check size={11} aria-hidden="true" /> : l.day}</span>
                  <span>{l.title}</span>
                </li>
              )
            })}
          </ol>
          <div className={styles.sideProgress}>
            <span>
              {DEMO_DAY - 1} / {TOTAL_DAYS} 天
            </span>
            <i>
              <b style={{ width: `${((DEMO_DAY - 1) / TOTAL_DAYS) * 100}%` }} />
            </i>
          </div>
        </aside>
        <div className={styles.stage}>
          <div className={styles.tabs} role="tablist" aria-label="课程环节">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" key={tab} className={styles.tabPanel}>
            {tab === 'recall' && <RecallPanel />}
            {tab === 'rule' && <RulePanel />}
            {tab === 'review' && <ReviewPanel />}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ================================================================== */
/* Outcome — the notice you can read on day 21                         */
/* ================================================================== */

const NOTICE: { line: Tok[]; zh: string }[] = [
  {
    line: [
      { t: '入口', rt: 'いりぐち', g: '入口处' },
      { t: 'で' },
      { t: '名前', rt: 'なまえ', g: '名字' },
      { t: 'を' },
      { t: '書いて', rb: '書', rt: 'か', form: '書く', g: '写' },
      { t: 'ください', g: '请……', gram: { day: 12, label: '请求' } },
      { t: '。' },
    ],
    zh: '请在入口处写下名字。',
  },
  {
    line: [
      { t: '部屋', rt: 'へや', g: '房间' },
      { t: 'の' },
      { t: '中', rt: 'なか', g: '里面' },
      { t: 'で' },
      { t: 'ご飯', rt: 'ごはん', g: '饭' },
      { t: 'を' },
      { t: '食べて', rb: '食', rt: 'た', form: '食べる', g: '吃' },
      { t: 'はいけません', g: '不可以……', gram: { day: 12, label: '禁止' } },
      { t: '。' },
    ],
    zh: '房间里不能吃东西。',
  },
  {
    line: [
      { t: '料金', rt: 'りょうきん', g: '费用' },
      { t: 'は' },
      { t: '無料', rt: 'むりょう', g: '免费' },
      { t: 'です' },
      { t: '。' },
    ],
    zh: '费用全免。',
  },
  {
    line: [
      { t: '何', rt: 'なに', g: '什么' },
      { t: 'か' },
      { t: 'あったら', form: 'ある', g: '如果有', gram: { day: 14, label: '条件' } },
      { t: '、' },
      { t: 'ここ', g: '这里' },
      { t: 'に' },
      { t: '電話', rt: 'でんわ', g: '电话' },
      { t: 'して', form: 'する', g: '做' },
      { t: 'ください', g: '请……', gram: { day: 12, label: '请求' } },
      { t: '。' },
    ],
    zh: '有什么事，请打这里的电话。',
  },
]
const tokDay = (tok: Tok) => WORD_DAY.get(tok.form ?? tok.t)
const TAPPABLE = NOTICE.flatMap((l) => l.line).filter((t) => t.g)
const MAX_DAY = Math.max(...TAPPABLE.map((t) => Math.max(tokDay(t) ?? 0, t.gram?.day ?? 0)))

function Outcome() {
  const [sel, setSel] = useState('1-7')
  const [kana, setKana] = useState(false)
  const [zh, setZh] = useState(false)
  const [li, ti] = sel.split('-').map(Number)
  const tok = NOTICE[li]?.line[ti]
  const day = tok ? tokDay(tok) : undefined

  return (
    <div className={styles.outcome} data-reveal>
      <div className={styles.paper}>
        <div className={styles.paperTools}>
          <button type="button" data-on={kana} onClick={() => setKana((v) => !v)}>
            假名
          </button>
          <button type="button" data-on={zh} onClick={() => setZh((v) => !v)}>
            译文
          </button>
        </div>
        <h3 lang="ja">お知らせ</h3>
        {NOTICE.map((l, lIdx) => (
          <div key={lIdx} className={styles.paperLine}>
            <p lang="ja">
              {l.line.map((t, tIdx) => {
                const key = `${lIdx}-${tIdx}`
                if (!t.g)
                  return (
                    <span key={key}>
                      <Ruby tok={t} show={kana} />
                    </span>
                  )
                return (
                  <button
                    key={key}
                    type="button"
                    className={styles.tok}
                    data-active={sel === key}
                    onClick={() => setSel(key)}
                    onMouseEnter={() => setSel(key)}
                    onFocus={() => setSel(key)}
                  >
                    <Ruby tok={t} show={kana} />
                  </button>
                )
              })}
            </p>
            <small data-show={zh}>{l.zh}</small>
          </div>
        ))}
      </div>
      <div className={styles.lookup} aria-live="polite">
        {tok && (
          <>
            <p className={styles.lookupWord} lang="ja">
              {tok.form ?? tok.t}
            </p>
            <p className={styles.lookupGloss}>
              {tok.rt && (
                <span lang="ja">
                  {tok.rt}
                  {tok.form ? '…' : ''}
                </span>
              )}
              {tok.g}
            </p>
            <p className={styles.lookupDay}>
              {day && <>第 {day} 天学过</>}
              {day && tok.gram && '　·　'}
              {tok.gram && (
                <>
                  第 {tok.gram.day} 天 · {tok.gram.label}
                </>
              )}
            </p>
          </>
        )}
        <p className={styles.lookupNote}>
          点通知里的任意一个词。这里的 {TAPPABLE.length} 个词和语法，全部出自前 {MAX_DAY} 天的课。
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
    q: '歌曲和番剧切片是做什么用的？',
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
          <div className={styles.faqA}>
            <div>
              <p>{f.a}</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

/* ================================================================== */
/* Page                                                                */
/* ================================================================== */

const METHOD = [
  {
    n: '01',
    title: '先讲明白',
    text: '每条规则配中文讲解和原创例句，并点明它最容易和谁搞混。',
  },
  {
    n: '02',
    title: '再自己想出来',
    text: '遮住答案先回想，再核对。答对与否、用了多久都会记录——只看过，不算学会。',
  },
  {
    n: '03',
    title: '快忘时再复习',
    text: '学过的词在第 1、3、7 天后自动回到复习队列。隔一段时间还能答对，才算掌握。',
  },
]

export function LandingPage() {
  const pageRef = useRef<HTMLDivElement | null>(null)
  useReveal(pageRef)
  const active = useActiveSection(NAV_IDS)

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
    if (meta) meta.content = '#fbfaf7'
    root.style.backgroundColor = '#fbfaf7'
    document.title = 'Happy Japanese · 21 天零基础日语阅读课'
    return () => {
      if (meta && prevColor) meta.content = prevColor
      root.style.backgroundColor = prevBg
      document.title = prevTitle
    }
  }, [])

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
  const ctaTo = `/course/${activeDay}`

  return (
    <div className={styles.page} ref={pageRef}>
      <header className={styles.nav} data-scrolled={scrolled}>
        <div className={styles.navInner}>
          <a href="#top" className={styles.brand} aria-label="Happy Japanese 回到顶部">
            <BrandMark />
            <span>Happy Japanese</span>
          </a>
          <nav className={styles.navLinks} aria-label="页面导航">
            {NAV.map((n) => (
              <a key={n.id} href={`#${n.id}`} data-active={active === n.id}>
                {n.label}
              </a>
            ))}
          </nav>
          <Link to={ctaTo} className={styles.navCta}>
            {ctaLabel}
          </Link>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className={styles.hero}>
          <p className={styles.eyebrow}>零基础日语阅读课</p>
          <h1 className={styles.heroTitle}>
            21 天，
            <br />
            从零读懂日语。
          </h1>
          <p className={styles.heroLead}>
            每天一节课、一小时以内。从五十音开始，学到能独立读懂日文通知、留言和短篇故事。
          </p>
          <div className={styles.ctas}>
            <Link to={ctaTo} className={styles.darkBtn}>
              {ctaLabel} <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <a href="#syllabus" className={styles.lightBtn}>
              查看 21 天课表
            </a>
          </div>
          <p className={styles.heroNote}>无需下载 · 无需注册 · 手机和电脑都能学</p>
        </section>

        {/* Product */}
        <section id="demo" className={styles.product}>
          <div className={styles.productFrame} data-reveal>
            <ProductWindow completed={completed} />
          </div>
          <p className={styles.productCaption}>真实课程片段 · 可以直接答题</p>
          <dl className={styles.facts} data-reveal>
            <div>
              <dt>课程</dt>
              <dd>
                {TOTAL_DAYS}
                <small>节</small>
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
              <dt>每课时长</dt>
              <dd>
                60
                <small>分钟以内</small>
              </dd>
            </div>
            <div>
              <dt>复习节奏</dt>
              <dd>
                1·3·7
                <small>天</small>
              </dd>
            </div>
          </dl>
        </section>

        {/* Method */}
        <section id="method" className={styles.section}>
          <div className={styles.split}>
            <div className={styles.splitHead} data-reveal>
              <p className={styles.eyebrow}>学习方法</p>
              <h2>
                不是看过，
                <br />
                而是真的会。
              </h2>
              <p>每一节课都走同一条路：讲解、回忆、阅读、复习。进度只来自你答对的题，而不是点了多少下。</p>
            </div>
            <ol className={styles.method}>
              {METHOD.map((m) => (
                <li key={m.n} data-reveal>
                  <span>{m.n}</span>
                  <div>
                    <h3>{m.title}</h3>
                    <p>{m.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Syllabus */}
        <section id="syllabus" className={styles.section}>
          <div className={styles.center} data-reveal>
            <p className={styles.eyebrow}>课表</p>
            <h2>21 天，四个阶段。</h2>
            <p>从认字形，到读懂一句话，再到读完一段完整的信息。</p>
          </div>
          <div className={styles.syllabus}>
            {readingStages.map((s, i) => (
              <div key={s.title} className={styles.stageBlock} data-reveal>
                <div className={styles.stageHead}>
                  <span className={styles.stageNo}>0{i + 1}</span>
                  <div>
                    <h3>{s.title}</h3>
                    <p>
                      第 {s.from}—{s.to} 天 · {s.description}
                    </p>
                  </div>
                </div>
                <ol className={styles.lessons}>
                  {readingCourse.slice(s.from - 1, s.to).map((l) => (
                    <li key={l.day}>
                      <Link to={`/course/${l.day}`} data-done={completed.has(l.day)}>
                        <span className={styles.lessonDay}>{String(l.day).padStart(2, '0')}</span>
                        <span className={styles.lessonTitle}>{l.title}</span>
                        {completed.has(l.day) ? (
                          <Check size={15} className={styles.lessonIcon} aria-label="已完成" />
                        ) : (
                          <ArrowUpRight size={15} className={styles.lessonIcon} aria-hidden="true" />
                        )}
                      </Link>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>

        {/* Outcome */}
        <section className={styles.section}>
          <div className={styles.center} data-reveal>
            <p className={styles.eyebrow}>学完之后</p>
            <h2>第 21 天，你能读懂这样一张通知。</h2>
            <p>不靠翻译软件，不靠猜。</p>
          </div>
          <Outcome />
        </section>

        {/* FAQ */}
        <section id="faq" className={styles.section}>
          <div className={styles.split}>
            <div className={styles.splitHead} data-reveal>
              <p className={styles.eyebrow}>常见问题</p>
              <h2>开始之前</h2>
            </div>
            <Faq />
          </div>
        </section>

        {/* Final */}
        <section className={styles.final} data-reveal>
          <h2>今天，从第 1 天开始。</h2>
          <p>打开浏览器就能学。</p>
          <Link to={ctaTo} className={styles.darkBtn}>
            {ctaLabel} <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <a href="#top" className={styles.brand}>
            <BrandMark />
            <span>Happy Japanese</span>
          </a>
          <nav aria-label="站点链接">
            <Link to="/course">课程</Link>
            <Link to="/review">复习</Link>
            <Link to="/songs">歌曲</Link>
            <Link to="/immersive">短视频</Link>
            <a href="https://github.com/1930850328/Happy-Japanese" target="_blank" rel="noreferrer">
              GitHub
            </a>
          </nav>
          <span className={styles.copy}>© 2026 Happy Japanese</span>
        </div>
      </footer>
    </div>
  )
}
