import { ArrowRight, ArrowUpRight, Check, Plus, RefreshCw, RotateCcw } from 'lucide-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'
import { Link } from 'react-router-dom'

import { readingCourse, readingCourseVersion } from '../data/readingCourse'
import { useCourseStore } from '../store/useCourseStore'
import { ANATOMY, FAQ, LOOP, ROUTE, STATS, WORDS, type Piece } from './landing/content'
import { Daruma } from './landing/Daruma'
import { DemoWindow } from './landing/Demo'
import styles from './LandingPage.module.css'

const TOTAL_DAYS = readingCourse.length
const GITHUB = 'https://github.com/1930850328/Happy-Japanese'

const NAV = [
  { id: 'demo', label: '演示' },
  { id: 'method', label: '方法' },
  { id: 'route', label: '路线' },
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

function useCourse() {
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
  const finished = completed.size === TOTAL_DAYS
  const activeDay = progress?.activeDay ?? 1
  const ctaLabel = finished ? '回看课程' : started ? `继续第 ${activeDay} 天` : '开始第 1 天'
  return { completed, started, finished, ctaLabel, ctaTo: `/course/${activeDay}` }
}

/** Headline text that only wraps at its commas. */
function Phrases({ text }: { text: string }) {
  return (
    <>
      {text.split(/(?<=，)/).map((part) => (
        <span key={part} className={styles.nb}>
          {part}
        </span>
      ))}
    </>
  )
}

/* ================================================================== */
/* Hero                                                                */
/* ================================================================== */

function Floats() {
  return (
    <div className={styles.floats} aria-hidden="true">
      <div className={`${styles.float} ${styles.fKana}`}>
        <div className={styles.floatCard}>
          <b lang="ja">あ</b>
          <span>a</span>
        </div>
      </div>
      <div className={`${styles.float} ${styles.fSub}`}>
        <div className={styles.floatCard}>
          <span className={styles.miniScreen}>
            <i />
            <em lang="ja">ゆっくりでいいよ</em>
          </span>
        </div>
      </div>
      <div className={`${styles.float} ${styles.fSong}`}>
        <div className={styles.floatCard}>
          <span className={styles.eq} data-playing="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span lang="ja">朝のひかり</span>
        </div>
      </div>
      <div className={`${styles.float} ${styles.fKanji}`}>
        <div className={styles.floatCard}>
          <ruby lang="ja">
            読<rt>よ</rt>
          </ruby>
          <span>N5</span>
        </div>
      </div>
      <div className={`${styles.float} ${styles.fDaruma}`}>
        <div className={styles.floatCard}>
          <Daruma eyes={1} flat />
        </div>
      </div>
      <div className={`${styles.float} ${styles.fReview}`}>
        <div className={styles.floatCard}>
          <RotateCcw size={15} strokeWidth={2.4} />
          <span>3 天后见</span>
        </div>
      </div>
      <i className={`${styles.spark} ${styles.s1}`} />
      <i className={`${styles.spark} ${styles.s2}`} />
      <i className={`${styles.spark} ${styles.s3}`} />
      <i className={`${styles.spark} ${styles.s4}`} />
    </div>
  )
}

function WordOfDay() {
  const [i, setI] = useState(0)
  const w = WORDS[i]
  return (
    <div className={styles.wod}>
      <span className={styles.wodLabel} lang="ja">
        今日のことば
      </span>
      <p className={styles.wodWord} key={i}>
        <ruby lang="ja">
          {w.ja}
          <rt>{w.kana}</rt>
        </ruby>
        <span>{w.zh}</span>
      </p>
      <button type="button" className={styles.wodNext} onClick={() => setI((v) => (v + 1) % WORDS.length)} aria-label="换一个词">
        <RefreshCw size={14} strokeWidth={2.4} />
      </button>
    </div>
  )
}

/* ================================================================== */
/* Method — tiny live illustrations                                    */
/* ================================================================== */

function Mini({ kind }: { kind: (typeof LOOP)[number]['key'] }) {
  if (kind === 'rule')
    return (
      <div className={styles.mini}>
        <p className={styles.miniRule} lang="ja">
          〜てもいい
        </p>
        <p className={styles.miniEq}>＝ 可以……</p>
      </div>
    )
  if (kind === 'spot')
    return (
      <div className={styles.mini}>
        <p className={styles.miniLine} lang="ja">
          <mark>食べてもいい</mark>ですよ
        </p>
      </div>
    )
  if (kind === 'recall')
    return (
      <div className={styles.mini}>
        <p className={`${styles.miniLine} ${styles.miniRecall}`} lang="ja">
          <ruby>
            冷蔵庫<rt>れいぞうこ</rt>
          </ruby>
        </p>
        <p className={styles.miniRo}>reizouko · 冰箱</p>
      </div>
    )
  return (
    <div className={styles.mini}>
      <ol className={styles.miniDots}>
        {['今天', '1 天', '3 天', '7 天'].map((d, i) => (
          <li key={d} style={{ '--i': i } as CSSProperties}>
            <i />
            {d}
          </li>
        ))}
      </ol>
    </div>
  )
}

/* ================================================================== */
/* Dark showcase — sentence anatomy                                    */
/* ================================================================== */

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

function Anatomy() {
  const [sel, setSel] = useState(2)
  const [kana, setKana] = useState(true)
  const p = ANATOMY[sel]
  return (
    <div className={styles.dark}>
      <div className={styles.darkMain}>
        <div className={styles.darkTop}>
          <span className={styles.darkTag}>
            <span className={styles.eq} data-playing="true" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            <span lang="ja">朝のひかり</span> · 第 4 句
          </span>
          <button type="button" className={styles.darkSwitch} aria-pressed={kana} onClick={() => setKana((k) => !k)}>
            <i aria-hidden="true" />
            假名
          </button>
        </div>

        <p className={styles.darkJa} lang="ja">
          {ANATOMY.map((piece, i) =>
            piece.role ? (
              <button key={i} type="button" data-on={sel === i} onClick={() => setSel(i)}>
                <span className={styles.darkWordJa}>
                  <PieceText piece={piece} kana={kana} />
                </span>
                <span className={styles.darkRole} lang="zh">
                  {piece.role}
                </span>
              </button>
            ) : (
              <span key={i} className={styles.darkPunct}>
                {piece.t}
              </span>
            ),
          )}
        </p>
        <p className={styles.darkZh}>只要和你一起走，就不害怕。</p>
      </div>

      <div className={styles.darkInfo} key={sel} aria-live="polite">
        <span className={styles.darkKicker}>{p.role}</span>
        <p className={styles.darkWord} lang="ja">
          {p.t}
        </p>
        <p className={styles.darkMeaning}>{p.zh}</p>
        {p.from && (
          <p className={styles.darkFrom} lang="ja">
            {p.from}
          </p>
        )}
        {p.ex && (
          <p className={styles.darkEx}>
            <span lang="ja">{p.ex[0]}</span>
            {p.ex[1]}
          </p>
        )}
        <p className={styles.darkLesson}>
          <Check size={14} strokeWidth={3} aria-hidden="true" />
          {p.lesson} 学过
        </p>
      </div>
    </div>
  )
}

/* ================================================================== */
/* FAQ                                                                 */
/* ================================================================== */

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
/* Final — paint the daruma's first eye                                */
/* ================================================================== */

function Wish({ started, finished, ctaLabel, ctaTo }: { started: boolean; finished: boolean; ctaLabel: string; ctaTo: string }) {
  const [wished, setWished] = useState(false)
  const eyes = finished ? 2 : started || wished ? 1 : 0
  return (
    <div className={styles.wish}>
      <button
        type="button"
        className={styles.wishDaruma}
        data-eyes={eyes}
        onClick={() => setWished(true)}
        aria-label={eyes === 0 ? '给达摩画上第一只眼睛' : '达摩'}
        key={eyes}
      >
        <Daruma eyes={eyes} />
      </button>
      <h2 id="final-title" className={styles.finalTitle}>
        {eyes === 0 ? (
          <>
            先许个愿，<span>再从第 1 天开始。</span>
          </>
        ) : eyes === 1 ? (
          <>
            愿望收到了，<span>另一只眼睛等你。</span>
          </>
        ) : (
          <>
            两只眼睛都画上了，<span>お疲れ様。</span>
          </>
        )}
      </h2>
      <p className={styles.sub}>
        {eyes === 0
          ? '日本人许愿时，会先给达摩画上一只眼睛；愿望实现了，再画另一只。点一下它试试。'
          : eyes === 1
            ? '第 21 天读完最后一篇，回来把另一只眼睛画上。它倒了会自己站起来，你也是。'
            : '21 天读完了。接下来的路，它陪你继续走。'}
      </p>
      <div className={styles.ctas}>
        <Link to={ctaTo} className={styles.btnDark} data-glow={eyes === 1 && wished}>
          {ctaLabel}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
        <Link to="/course" className={styles.btnLight}>
          看看 21 天课表
        </Link>
      </div>
    </div>
  )
}

/* ================================================================== */
/* Page                                                                */
/* ================================================================== */

export function LandingPage() {
  const pageRef = useRef<HTMLDivElement | null>(null)
  const heroRef = useRef<HTMLElement | null>(null)
  useReveal(pageRef)
  const { completed, started, finished, ctaLabel, ctaTo } = useCourse()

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
    document.title = 'Happy Japanese · 从あ开始，读懂日语'
    return () => {
      if (meta && prevColor) meta.content = prevColor
      root.style.backgroundColor = prevBg
      document.title = prevTitle
    }
  }, [])

  // Floating cards drift a little with the pointer.
  const onHeroMove = (e: ReactPointerEvent<HTMLElement>) => {
    const el = heroRef.current
    if (!el || e.pointerType !== 'mouse') return
    const r = el.getBoundingClientRect()
    el.style.setProperty('--mx', String(((e.clientX - r.left) / r.width - 0.5) * 2))
    el.style.setProperty('--my', String(((e.clientY - r.top) / r.height - 0.5) * 2))
  }

  return (
    <div className={styles.page} ref={pageRef}>
      <header className={styles.nav} data-scrolled={scrolled}>
        <div className={styles.navInner}>
          <a href="#top" className={styles.brand} aria-label="Happy Japanese 回到顶部">
            <Daruma eyes={finished ? 2 : 1} flat className={styles.brandMark} />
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
            <Link to="/read" className={styles.navCta}>
              开始学习
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className={styles.hero} aria-labelledby="hero-title" ref={heroRef} onPointerMove={onHeroMove}>
          <Floats />
          <div className={styles.heroInner}>
            <a href="#demo" className={styles.pill}>
              <b>v2.0</b>
              歌词课上线：1,200 首日歌逐词可点
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
            <h1 id="hero-title" className={styles.title}>
              <span className={styles.titleLine}>
                从
                <span className={styles.kanaTile} lang="ja">
                  あ
                </span>
                开始，
              </span>
              <span className={`${styles.titleLine} ${styles.titleWarm}`}>读懂日语。</span>
            </h1>
            <p className={styles.lead}>
              每天一课，把讲解、阅读、回忆和复习连成一条线。你听的歌、追的番，都会变成读得懂的课文。
            </p>
            <WordOfDay />
            <div className={styles.ctas}>
              <Link to="/read" className={styles.btnDark}>
                开始 60 课只读课
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <a href="#demo" className={styles.btnLight}>
                先试一句
              </a>
            </div>
            <Link to={ctaTo} className={styles.subEntry}>
              <b>{started ? ctaLabel : '21 天每日课程'}</b>
              <span>原来的每日课程还在这里</span>
              <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
            <p className={styles.meta}>
              <span>免费开始</span>
              <span>无需注册</span>
              <span>Web · iOS · Android</span>
              <span>进度多端同步</span>
            </p>
          </div>
        </section>

        {/* Demo */}
        <section id="demo" className={`${styles.section} ${styles.gray}`} aria-labelledby="demo-title">
          <div className={styles.head} data-reveal>
            <span className={styles.eyebrow}>在线试用</span>
            <h2 id="demo-title" className={styles.h2}>
              <Phrases text="别听我们说，自己试一句。" />
            </h2>
            <p className={styles.sub}>四个页签都是能点、能拖、能出声的真东西。</p>
          </div>
          <div className={styles.windowWrap} data-reveal>
            <DemoWindow />
          </div>
        </section>

        {/* Method */}
        <section id="method" className={styles.section} aria-labelledby="method-title">
          <div className={styles.head} data-reveal>
            <span className={styles.eyebrow}>学习方法</span>
            <h2 id="method-title" className={styles.h2}>
              <Phrases text="一课四步，少一步都不算会。" />
            </h2>
            <p className={styles.sub}>进度只来自你答对的题，和隔了几天还答得对的题。</p>
          </div>
          <ol className={styles.loop}>
            {LOOP.map((s, i) => (
              <li key={s.key} className={styles.card} data-reveal style={{ '--d': `${i * 80}ms` } as CSSProperties}>
                <Mini kind={s.key} />
                <span className={styles.loopNum}>
                  <b>0{i + 1}</b> / 0{LOOP.length}
                </span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Dark showcase */}
        <section className={`${styles.section} ${styles.gray}`} aria-labelledby="dark-title">
          <div className={styles.head} data-reveal>
            <span className={styles.eyebrow}>句子解析</span>
            <h2 id="dark-title" className={styles.h2}>
              <Phrases text="一句歌词，拆开给你看。" />
            </h2>
            <p className={styles.sub}>每一块是什么词、从哪个原形变来、你在哪一课学过，点一下就知道。</p>
          </div>
          <div className={styles.darkWrap} data-reveal>
            <Anatomy />
          </div>
        </section>

        {/* Route */}
        <section id="route" className={styles.section} aria-labelledby="route-title">
          <div className={styles.head} data-reveal>
            <span className={styles.eyebrow}>学习路线</span>
            <h2 id="route-title" className={styles.h2}>
              <Phrases text="从五十音，一路读到 N1。" />
            </h2>
            <p className={styles.sub}>每一站都用“能读懂什么”来定义，而不是背了多少。</p>
          </div>

          <ol className={styles.route} data-reveal>
            {ROUTE.map((r, i) => (
              <li key={r.level} data-now={i === 0}>
                <span className={styles.routeDot} aria-hidden="true" />
                <span className={styles.routeLevel}>{r.level}</span>
                <span className={styles.routeSpan}>{r.span}</span>
                <span className={styles.routeGoal}>{r.goal}</span>
                <span className={styles.routeWords}>{r.words}</span>
              </li>
            ))}
          </ol>

          <div className={`${styles.card} ${styles.days}`} data-reveal>
            <div>
              <span className={styles.tagWarm}>从这里开始</span>
              <h3>入门 21 天</h3>
              <p>每天一个圆点，点哪天进哪天。</p>
            </div>
            <ul>
              {readingCourse.map((l) => (
                <li key={l.day}>
                  <Link
                    to={`/course/${l.day}`}
                    data-done={completed.has(l.day)}
                    title={`第 ${l.day} 天：${l.title}`}
                    aria-label={`第 ${l.day} 天：${l.title}${completed.has(l.day) ? '（已完成）' : ''}`}
                  >
                    {completed.has(l.day) ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : l.day}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <dl className={styles.stats} data-reveal>
            {STATS.map((s) => (
              <div key={s.label}>
                <dd>
                  {s.n}
                  <small>{s.unit}</small>
                </dd>
                <dt>{s.label}</dt>
              </div>
            ))}
          </dl>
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
          <div data-reveal>
            <Wish started={started} finished={finished} ctaLabel={ctaLabel} ctaTo={ctaTo} />
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <a href="#top" className={styles.brand}>
            <Daruma eyes={finished ? 2 : 1} flat className={styles.brandMark} />
            Happy Japanese
          </a>
          <nav aria-label="站点链接">
            <Link to="/course">课程</Link>
            <Link to="/read">只读课</Link>
            <Link to="/review">复习</Link>
            <Link to="/songs">歌曲</Link>
            <Link to="/immersive">短视频</Link>
            <a href={GITHUB} target="_blank" rel="noreferrer">
              GitHub
            </a>
          </nav>
          <p lang="ja">七転び八起き · © 2026</p>
        </div>
      </footer>
    </div>
  )
}
