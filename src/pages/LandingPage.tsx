import '@fontsource/noto-serif-sc/600.css'
import '@fontsource/noto-serif-sc/900.css'
import '@fontsource/noto-serif-jp/600.css'
import '@fontsource/noto-serif-jp/700.css'

import { ArrowRight, ArrowUpRight, Check, ChevronDown, Moon, RotateCcw, Sun, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Link } from 'react-router-dom'

import inventory from '../../learning-materials/02-course-design/inventory.json'
import { readingCourse, readingCourseVersion, readingStages } from '../data/readingCourse'
import { useCourseStore } from '../store/useCourseStore'
import styles from './LandingPage.module.css'

/* ================================================================== */
/* Course facts — everything below is read from the real curriculum.   */
/* ================================================================== */

const WORD_DAY = new Map(inventory.words.map((w) => [w.form, w.first_day]))
const TOTAL_WORDS = inventory.words.length
const TOTAL_DAYS = readingCourse.length
const DEMO_DAY = 12
const demoLesson = readingCourse[DEMO_DAY - 1]

const stageOfDay = (day: number) => readingStages.findIndex((s) => day >= s.from && day <= s.to)

const NAV = [
  { id: 'demo', label: '示范' },
  { id: 'loop', label: '方法' },
  { id: 'route', label: '路线' },
  { id: 'features', label: '能力' },
  { id: 'start', label: '上手' },
  { id: 'faq', label: '问答' },
] as const
const NAV_IDS = NAV.map((n) => n.id)

/* ================================================================== */
/* Hooks                                                               */
/* ================================================================== */

type Theme = 'dark' | 'light'
const THEME_KEY = 'hj-landing-theme'

function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_KEY)
    if (stored === 'dark' || stored === 'light') return stored
  } catch {
    /* storage unavailable: fall through to default */
  }
  return 'dark'
}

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
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 },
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
      { rootMargin: '-42% 0px -52% 0px' },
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
/* Small pieces                                                        */
/* ================================================================== */

function BrandMark() {
  return (
    <svg viewBox="0 0 32 32" className={styles.brandMark} aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="9" className={styles.brandMarkBg} />
      <circle cx="22.5" cy="9.5" r="3" className={styles.brandMarkSun} />
      <text x="15" y="23.5" textAnchor="middle" className={styles.brandMarkGlyph}>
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
        <rt className={show ? styles.rtOn : styles.rtOff}>{tok.rt}</rt>
      </ruby>
      {tok.t.slice(base.length)}
    </>
  )
}

/* ================================================================== */
/* Hero                                                                */
/* ================================================================== */

const HERO_LINE: Tok[] = [
  { t: 'ここ' },
  { t: 'で' },
  { t: '本', rt: 'ほん' },
  { t: 'を' },
  { t: '読んで', rb: '読', rt: 'よ' },
  { t: 'もいいです' },
  { t: '。' },
]

function HeroSentence() {
  const [open, setOpen] = useState(false)
  return (
    <div className={styles.lineBox} data-open={open}>
      <span className={styles.lineTag}>今日の一文</span>
      <p className={styles.lineJa} lang="ja">
        {HERO_LINE.map((tok, i) => (
          <span key={i} className={tok.t === 'もいいです' ? styles.lineHit : undefined}>
            <Ruby tok={tok} show={open} />
          </span>
        ))}
      </p>
      <button type="button" className={styles.lineToggle} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {open ? '收起' : '看读音'}
      </button>
      <p className={styles.lineZh} aria-hidden={!open}>
        可以在这里看书。<span>第 {DEMO_DAY} 天 · て形＋もいい ＝ 许可</span>
      </p>
    </div>
  )
}

const FLOATERS = [
  { ch: 'あ', x: '6%', y: '20%', d: 0 },
  { ch: 'カ', x: '89%', y: '17%', d: 1.4 },
  { ch: '読', x: '4%', y: '62%', d: 2.1 },
  { ch: '文', x: '91%', y: '58%', d: 0.7 },
  { ch: 'ん', x: '17%', y: '86%', d: 2.8 },
  { ch: '本', x: '80%', y: '88%', d: 1.9 },
]

/* ================================================================== */
/* Live lesson demo                                                    */
/* ================================================================== */

const DEMO_TABS = [
  { id: 'rule', label: '讲解', hint: '先看规则' },
  { id: 'recall', label: '回忆', hint: '不看提示作答' },
  { id: 'read', label: '阅读', hint: '读一张通知' },
  { id: 'review', label: '复习', hint: '今天到期的词' },
] as const
type DemoTab = (typeof DEMO_TABS)[number]['id']

const RULES = [
  { kind: '请求', form: 'て形 ＋ ください', pre: 'ここに', hit: '座ってください', post: '。', zh: '请坐这里。' },
  { kind: '许可', form: 'て形 ＋ もいい', pre: 'この本を', hit: '見てもいい', post: 'です。', zh: '可以看这本书。' },
  { kind: '禁止', form: 'て形 ＋ はいけません', pre: 'ここで写真を', hit: '見せてはいけません', post: '。', zh: '这里不可以展示照片。' },
  { kind: '不必', form: 'ない → なくてもいい', pre: '今日は学校に', hit: '行かなくてもいい', post: 'です。', zh: '今天不必去学校。' },
]

function RulePanel() {
  const [active, setActive] = useState(2)
  return (
    <div className={styles.panelBody}>
      <div className={styles.panelHead}>
        <span className={styles.kicker}>第 {DEMO_DAY} 天 · 第 3 节</span>
        <h4>四种关系必须分清</h4>
        <p>读的时候把整个结构认出来，不按中文逐个否定相抵去猜。</p>
      </div>
      <div className={styles.ruleList} role="list">
        {RULES.map((rule, i) => (
          <button
            key={rule.kind}
            type="button"
            role="listitem"
            className={styles.ruleRow}
            data-active={active === i}
            onClick={() => setActive(i)}
            onMouseEnter={() => setActive(i)}
          >
            <span className={styles.ruleKind}>{rule.kind}</span>
            <span className={styles.ruleForm} lang="ja">{rule.form}</span>
            <span className={styles.ruleJa} lang="ja">
              {rule.pre}
              <mark>{rule.hit}</mark>
              {rule.post}
            </span>
            <span className={styles.ruleZh}>{rule.zh}</span>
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
  { ja: 'ここに入らないでください。', answer: '请求', why: 'ないでください 是请对方不要做——仍是请求，不是规定。' },
]
const QUIZ_OPTIONS = ['请求', '许可', '禁止', '不必']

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
  const next = () => {
    setPicked(null)
    setIdx((i) => i + 1)
  }
  const restart = () => {
    setPicked(null)
    setResults([])
    setIdx(0)
  }

  if (done) {
    const correct = results.filter((r) => r.ok).length
    const avg = results.reduce((sum, r) => sum + r.ms, 0) / Math.max(results.length, 1) / 1000
    return (
      <div className={styles.panelBody}>
        <div className={styles.quizSummary}>
          <span className={styles.kicker}>本组结果</span>
          <div className={styles.summaryStats}>
            <div>
              <strong>
                {correct}
                <small>/ {QUIZ.length}</small>
              </strong>
              <span>答对</span>
            </div>
            <div>
              <strong>
                {avg.toFixed(1)}
                <small>秒</small>
              </strong>
              <span>平均反应</span>
            </div>
            <div>
              <strong>
                3<small>天后</small>
              </strong>
              <span>再考一次</span>
            </div>
          </div>
          <p>正确率、反应时间和隔几天后的回忆一起决定掌握度——只点过、看过，不算学会。</p>
          <button type="button" className={styles.ghostBtn} onClick={restart}>
            <RotateCcw size={15} aria-hidden="true" /> 再做一遍
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.panelBody}>
      <div className={styles.quizTop}>
        <span className={styles.kicker}>
          主动回忆 · {idx + 1} / {QUIZ.length}
        </span>
        <div className={styles.quizDots} aria-hidden="true">
          {QUIZ.map((_, i) => (
            <i key={i} data-state={i < results.length ? (results[i].ok ? 'ok' : 'bad') : i === idx ? 'now' : 'todo'} />
          ))}
        </div>
      </div>
      <p className={styles.quizQ}>这句话是请求、许可、禁止，还是不必？</p>
      <p className={styles.quizJa} lang="ja">
        {q.ja}
      </p>
      <div className={styles.quizOptions}>
        {QUIZ_OPTIONS.map((option) => {
          const state = !picked ? 'idle' : option === q.answer ? 'right' : option === picked ? 'wrong' : 'dim'
          return (
            <button key={option} type="button" data-state={state} onClick={() => pick(option)} disabled={Boolean(picked)}>
              {option}
              {state === 'right' && <Check size={16} aria-hidden="true" />}
              {state === 'wrong' && <X size={16} aria-hidden="true" />}
            </button>
          )
        })}
      </div>
      <div className={styles.quizFeedback} data-show={Boolean(picked)} aria-live="polite">
        {picked && (
          <>
            <p>
              <strong>{picked === q.answer ? '答对了。' : `是「${q.answer}」。`}</strong>
              {q.why}
            </p>
            <button type="button" className={styles.solidBtnSm} onClick={next}>
              {idx === QUIZ.length - 1 ? '看结果' : '下一题'} <ArrowRight size={15} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    </div>
  )
}

const NOTICE: { line: Tok[]; zh: string }[] = [
  {
    line: [
      { t: '入口', rt: 'いりぐち', g: '入口' },
      { t: 'で' },
      { t: '名前', rt: 'なまえ', g: '名字' },
      { t: 'を' },
      { t: '書いて', rb: '書', rt: 'か', form: '書く', g: '写（て形）' },
      { t: 'ください', g: '请……', gram: { day: 12, label: '请求：て形＋ください' } },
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
      { t: 'ご飯', rb: 'ご飯', rt: 'ごはん', g: '饭' },
      { t: 'を' },
      { t: '食べて', rb: '食', rt: 'た', form: '食べる', g: '吃（て形）' },
      { t: 'はいけません', g: '不可以', gram: { day: 12, label: '禁止：てはいけません' } },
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
      { t: 'あったら', form: 'ある', g: '如果有', gram: { day: 14, label: '条件：たら' } },
      { t: '、' },
      { t: 'ここ', g: '这里' },
      { t: 'に' },
      { t: '電話', rt: 'でんわ', g: '电话' },
      { t: 'して', form: 'する', g: '做（て形）' },
      { t: 'ください', g: '请……', gram: { day: 12, label: '请求：て形＋ください' } },
      { t: '。' },
    ],
    zh: '有什么事，请打这里的电话。',
  },
]

const tokDay = (tok: Tok) => WORD_DAY.get(tok.form ?? tok.t)
const NOTICE_TAPPABLE = NOTICE.flatMap((l) => l.line).filter((t) => t.g)
const NOTICE_MAX_DAY = Math.max(...NOTICE_TAPPABLE.map((t) => Math.max(tokDay(t) ?? 0, t.gram?.day ?? 0)))

function ReadPanel() {
  const [sel, setSel] = useState<string>('1-7')
  const [kana, setKana] = useState(true)
  const [showZh, setShowZh] = useState(false)
  const [li, ti] = sel.split('-').map(Number)
  const tok = NOTICE[li]?.line[ti]
  const day = tok ? tokDay(tok) : undefined

  return (
    <div className={`${styles.panelBody} ${styles.readGrid}`}>
      <div>
        <div className={styles.readTools}>
          <span className={styles.kicker}>连续阅读 · 仿第 20 天练习</span>
          <div className={styles.miniSwitches}>
            <button type="button" data-on={kana} onClick={() => setKana((v) => !v)}>
              假名
            </button>
            <button type="button" data-on={showZh} onClick={() => setShowZh((v) => !v)}>
              译文
            </button>
          </div>
        </div>
        <article className={styles.notice} lang="ja">
          <h5>お知らせ</h5>
          {NOTICE.map((l, lIdx) => (
            <div key={lIdx} className={styles.noticeLine}>
              <p>
                {l.line.map((t, tIdx) => {
                  const key = `${lIdx}-${tIdx}`
                  if (!t.g) return <span key={key}><Ruby tok={t} show={kana} /></span>
                  return (
                    <button
                      key={key}
                      type="button"
                      className={styles.tok}
                      data-gram={Boolean(t.gram)}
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
              <small lang="zh-CN" data-show={showZh}>{l.zh}</small>
            </div>
          ))}
        </article>
      </div>
      <aside className={styles.tokCard} aria-live="polite">
        {tok ? (
          <>
            <span className={styles.kicker}>{tok.gram ? '语法块' : '词'}</span>
            <strong lang="ja" data-long={(tok.form ?? tok.t).length > 4}>
              {tok.form ?? tok.t}
            </strong>
            {tok.rt && <em lang="ja">{tok.rt}{tok.form ? '…' : ''}</em>}
            <p>{tok.g}</p>
            <div className={styles.tokChips}>
              {day && <span>第 {day} 天学过</span>}
              {tok.gram && <span data-gram>第 {tok.gram.day} 天 · {tok.gram.label}</span>}
            </div>
          </>
        ) : (
          <p>点通知里任意一个词，看它是哪一天学的。</p>
        )}
        <footer>
          通知里可点的 {NOTICE_TAPPABLE.length} 个词与语法，全部在前 {NOTICE_MAX_DAY} 天的课里学过。
        </footer>
      </aside>
    </div>
  )
}

function ReviewPanel() {
  const words = useMemo(() => demoLesson.review.slice(0, 7), [])
  const [open, setOpen] = useState<Record<string, 'shown' | 'ok' | 'again'>>({})
  const mark = (form: string, v: 'ok' | 'again') => setOpen((o) => ({ ...o, [form]: v }))
  const remembered = Object.values(open).filter((v) => v === 'ok').length
  const again = Object.values(open).filter((v) => v === 'again').length

  return (
    <div className={styles.panelBody}>
      <div className={styles.reviewHead}>
        <div>
          <span className={styles.kicker}>第 {DEMO_DAY} 天 · 到期复习</span>
          <h4>今天到期 {demoLesson.review.length} 个词</h4>
        </div>
        <div className={styles.reviewTally}>
          <span data-kind="ok">记得 {remembered}</span>
          <span data-kind="again">再来 {again}</span>
        </div>
      </div>
      <p className={styles.panelNote}>
        这里先放 {words.length} 个：遮住释义自己想，再点开核对。学完后隔 1、3、7 天，每个词会回来三次。
      </p>
      <ul className={styles.reviewList}>
        {words.map((w) => {
          const state = open[w.form]
          const nth = w.recall_days.indexOf(DEMO_DAY) + 1
          return (
            <li key={w.form} data-state={state ?? 'hidden'}>
              <span className={styles.reviewForm} lang="ja">{w.form}</span>
              <span className={styles.reviewMeta}>
                第 {w.first_day} 天 · 第 {nth} 次回想
              </span>
              {state ? (
                <span className={styles.reviewGloss}>
                  <em lang="ja">{w.reading}</em> {w.gloss.split('；')[0]}
                </span>
              ) : (
                <button type="button" className={styles.reviewReveal} onClick={() => setOpen((o) => ({ ...o, [w.form]: 'shown' }))}>
                  想好了，核对
                </button>
              )}
              {state === 'shown' && (
                <span className={styles.reviewActs}>
                  <button type="button" onClick={() => mark(w.form, 'ok')} aria-label={`记得 ${w.form}`}>
                    <Check size={14} aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => mark(w.form, 'again')} aria-label={`没想起 ${w.form}`}>
                    <X size={14} aria-hidden="true" />
                  </button>
                </span>
              )}
              {(state === 'ok' || state === 'again') && (
                <span className={styles.reviewResult} data-kind={state}>
                  {state === 'ok' ? '下次照常' : '明天再来'}
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function LessonDemo() {
  const [tab, setTab] = useState<DemoTab>('recall')
  const sideDays = readingCourse.slice(DEMO_DAY - 3, DEMO_DAY + 2)

  return (
    <div className={styles.window} data-reveal>
      <div className={styles.windowBar}>
        <span className={styles.dots} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className={styles.url}>happy-japanese / course / {DEMO_DAY}</span>
        <span className={styles.windowMeta}>60 分钟上限</span>
      </div>
      <div className={styles.windowBody}>
        <aside className={styles.side}>
          <span className={styles.sideLabel}>
            {readingStages[stageOfDay(DEMO_DAY)].title} · 第 {readingStages[stageOfDay(DEMO_DAY)].from}—
            {readingStages[stageOfDay(DEMO_DAY)].to} 天
          </span>
          <ul>
            {sideDays.map((l) => (
              <li key={l.day} data-state={l.day < DEMO_DAY ? 'done' : l.day === DEMO_DAY ? 'now' : 'next'}>
                <span className={styles.sideNum}>{l.day < DEMO_DAY ? <Check size={12} aria-hidden="true" /> : l.day}</span>
                <span className={styles.sideTitle}>{l.title}</span>
              </li>
            ))}
          </ul>
          <div className={styles.sideFoot}>
            <span>课程进度</span>
            <div className={styles.meter}>
              <i style={{ width: `${((DEMO_DAY - 1) / TOTAL_DAYS) * 100}%` }} />
            </div>
            <span>
              {DEMO_DAY - 1} / {TOTAL_DAYS} 天
            </span>
          </div>
        </aside>
        <div className={styles.main}>
          <div className={styles.tabs} role="tablist" aria-label="一节课的四个环节">
            {DEMO_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={styles.tab}
                onClick={() => setTab(t.id)}
              >
                {t.label}
                <small>{t.hint}</small>
              </button>
            ))}
          </div>
          <div className={styles.panel} role="tabpanel" key={tab}>
            {tab === 'rule' && <RulePanel />}
            {tab === 'recall' && <RecallPanel />}
            {tab === 'read' && <ReadPanel />}
            {tab === 'review' && <ReviewPanel />}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ================================================================== */
/* Learning loop — sticky storytelling                                 */
/* ================================================================== */

const LOOP = [
  {
    title: '先理解规则',
    lead: '每条规则配中文讲解和原创例句，并点明它最容易和谁搞混。',
    body: 'て形＋もいい 是许可，て形＋はいけない 是禁止——同一个 て形，后面接什么才决定意思。',
  },
  {
    title: '在语境里认出来',
    lead: '不是背公式，而是在句子里一眼认出整块结构。',
    body: '看到 見せてはいけません，就知道这一整块是禁止，而不是去拆「见せて」「不行」再拼回来。',
  },
  {
    title: '主动回忆',
    lead: '遮住释义，自己先想。答案收在「核对」后面。',
    body: '先回想、再核对，想出来的才算数；看着答案点「我会了」不会被计入进度。',
  },
  {
    title: '换一道新题',
    lead: '第一次见的选择题答对，不等于学会。',
    body: '同一条规则换一个没见过的句子再考一次：立たなくてもいい 是「不必站」，不是「不许站」。',
  },
  {
    title: '分级阅读',
    lead: '只用学过的词，读留言、通知和短对话。',
    body: '读完再对照问题核对信息：谁、什么时候、能不能、要做什么。读对了才往下走。',
  },
  {
    title: '隔几天再考',
    lead: '学完隔 1、3、7 天，词会回到复习队列。',
    body: '隔一段时间还能答对，才计入掌握。快忘的时候来复习，比天天刷熟词有效得多。',
  },
]

function LoopVisual({ step }: { step: number }) {
  return (
    <div className={styles.loopStage} data-step={step}>
      <div className={styles.loopScene} data-on={step === 0}>
        <div className={styles.formula} lang="ja">
          <span>て形</span>
          <b>＋</b>
          <span>もいい</span>
          <b>＝</b>
          <span className={styles.formulaZh}>可以做</span>
        </div>
        <div className={`${styles.formula} ${styles.formulaMuted}`} lang="ja">
          <span>て形</span>
          <b>＋</b>
          <span>はいけない</span>
          <b>＝</b>
          <span className={styles.formulaZh}>不许做</span>
        </div>
        <p className={styles.sceneCaption}>同一个 て形，后半句决定意思</p>
      </div>

      <div className={styles.loopScene} data-on={step === 1}>
        <p className={styles.sceneSentence} lang="ja">
          ここで写真を<span className={styles.sceneHit}>見せてはいけません<em>禁止</em></span>。
        </p>
        <p className={styles.sceneCaption}>整块认出来，不拆开逐字翻</p>
      </div>

      <div className={styles.loopScene} data-on={step === 2}>
        <div className={styles.flash}>
          <span lang="ja">入れる</span>
          <small lang="ja">いれる</small>
          <div className={styles.flashCover}>
            <span>放入；与 入る（进入）不同</span>
            <i>先想，再核对</i>
          </div>
        </div>
      </div>

      <div className={styles.loopScene} data-on={step === 3}>
        <p className={styles.sceneSentence} lang="ja">
          立たなくてもいい。座ってください。
        </p>
        <div className={styles.choices}>
          <span data-kind="wrong">
            <X size={14} aria-hidden="true" /> 不许站起来
          </span>
          <span data-kind="right">
            <Check size={14} aria-hidden="true" /> 不必站，请坐
          </span>
        </div>
      </div>

      <div className={styles.loopScene} data-on={step === 4}>
        <div className={styles.graded} lang="ja">
          {[
            ['明日', 6],
            ['は', 0],
            ['雨', 10],
            ['です', 0],
            ['。', 0],
            ['だから', 10],
            ['、', 0],
            ['学校', 3],
            ['に', 0],
            ['行かなくてもいい', 12],
            ['です', 0],
            ['。', 0],
          ].map(([w, d], i) => (
            <span key={i} data-stage={d ? stageOfDay(d as number) : undefined}>
              {w}
            </span>
          ))}
        </div>
        <div className={styles.stageLegend}>
          {readingStages.map((s, i) => (
            <span key={s.title} data-stage={i}>
              第 {s.from}—{s.to} 天
            </span>
          ))}
        </div>
      </div>

      <div className={styles.loopScene} data-on={step === 5}>
        <div className={styles.spaced}>
          <div className={styles.spacedLine} />
          {[
            { d: 12, label: '学', gap: '' },
            { d: 13, label: '回想', gap: '+1' },
            { d: 15, label: '回想', gap: '+3' },
            { d: 19, label: '回想', gap: '+7' },
          ].map((p, i) => (
            <div key={p.d} className={styles.spacedPoint} style={{ '--x': `${((p.d - 12) / 8) * 86 + 7}%`, '--i': i } as CSSProperties}>
              <i />
              <b>第 {p.d} 天</b>
              <span>
                {p.label}
                {p.gap && <em>{p.gap}</em>}
              </span>
            </div>
          ))}
        </div>
        <p className={styles.sceneCaption}>第 12 天学的 入れる，会在第 13、15、19 天回来</p>
      </div>
    </div>
  )
}

function LearningLoop() {
  const [step, setStep] = useState(0)
  const refs = useRef<(HTMLElement | null)[]>([])

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setStep(Number((entry.target as HTMLElement).dataset.index))
        }
      },
      // on narrow screens the sticky card covers the top half, so read the step in the lower half
      { rootMargin: window.matchMedia('(max-width: 900px)').matches ? '-68% 0px -22% 0px' : '-45% 0px -45% 0px' },
    )
    refs.current.forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [])

  return (
    <div className={styles.loopGrid}>
      <div className={styles.loopSticky}>
        <div className={styles.loopCard}>
          <div className={styles.loopCardHead}>
            <span>
              {String(step + 1).padStart(2, '0')} / {String(LOOP.length).padStart(2, '0')} · {LOOP[step].title}
            </span>
            <div className={styles.loopProgress} aria-hidden="true">
              <i style={{ width: `${((step + 1) / LOOP.length) * 100}%` }} />
            </div>
          </div>
          <LoopVisual step={step} />
        </div>
      </div>
      <ol className={styles.loopSteps}>
        {LOOP.map((s, i) => (
          <li
            key={s.title}
            ref={(el) => {
              refs.current[i] = el
            }}
            data-index={i}
            data-active={step === i}
            className={styles.loopStep}
          >
            <span className={styles.loopNum}>
              {String(i + 1).padStart(2, '0')} / {String(LOOP.length).padStart(2, '0')}
            </span>
            <h3>{s.title}</h3>
            <p className={styles.loopLead}>{s.lead}</p>
            <p className={styles.loopBody}>{s.body}</p>
          </li>
        ))}
      </ol>
    </div>
  )
}

/* ================================================================== */
/* Route                                                               */
/* ================================================================== */

function CourseRoute({ completed, activeDay }: { completed: Set<number>; activeDay: number }) {
  const [day, setDay] = useState(activeDay)
  const lesson = readingCourse[day - 1]
  const stage = stageOfDay(day)

  return (
    <div className={styles.route}>
      <div className={styles.stages}>
        {readingStages.map((s, i) => (
          <div key={s.title} className={styles.stage} data-stage={i} data-current={stage === i} data-reveal>
            <span className={styles.stageMark} lang="ja" aria-hidden="true">
              {s.mark}
            </span>
            <span className={styles.stageRange}>
              第 {s.from}—{s.to} 天
            </span>
            <h3>{s.title}</h3>
            <p>{s.description}</p>
            <div className={styles.dayChips}>
              {readingCourse.slice(s.from - 1, s.to).map((l) => (
                <button
                  key={l.day}
                  type="button"
                  data-active={day === l.day}
                  data-done={completed.has(l.day)}
                  onClick={() => setDay(l.day)}
                  onMouseEnter={() => setDay(l.day)}
                  aria-label={`第 ${l.day} 天：${l.title}`}
                >
                  {l.day}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className={styles.dayDetail} data-stage={stage} aria-live="polite">
        <div className={styles.dayDetailMain}>
          <span className={styles.kicker}>
            第 {lesson.day} 天 · {readingStages[stage].title}
            {completed.has(lesson.day) && ' · 已完成'}
          </span>
          <h4>{lesson.title}</h4>
          <div className={styles.dayWords} lang="ja">
            {lesson.words.slice(0, 9).map((w) => (
              <span key={w.form}>
                {w.form}
                <small>{w.gloss.split(/[；、，]/)[0]}</small>
              </span>
            ))}
            {lesson.words.length > 9 && <span className={styles.dayMore}>+{lesson.words.length - 9}</span>}
          </div>
        </div>
        <div className={styles.dayDetailSide}>
          <div>
            <strong>{lesson.words.length}</strong>
            <span>新词</span>
          </div>
          <div>
            <strong>{lesson.review.length}</strong>
            <span>到期复习</span>
          </div>
          <div>
            <strong>60</strong>
            <span>分钟上限</span>
          </div>
          <Link to={`/course/${lesson.day}`} className={styles.dayOpen}>
            打开这一天 <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  )
}

/* ================================================================== */
/* Feature bento                                                       */
/* ================================================================== */

function CurveArt() {
  // retention curve with reviews at +1, +3, +7 days
  const w = 520
  const h = 150
  const x = (d: number) => 20 + (d / 10) * (w - 40)
  const decay = (d0: number, d: number, k: number) => Math.exp(-(d - d0) / k)
  const ks = [1.2, 2.6, 5, 11]
  const reviews = [0, 1, 4, 8]
  const y = (r: number) => 18 + (1 - r) * (h - 40)
  const main: string[] = []
  reviews.forEach((start, seg) => {
    const end = reviews[seg + 1] ?? 10
    for (let d = start; d <= end + 0.001; d += 0.1) {
      main.push(`${main.length ? 'L' : 'M'}${x(d).toFixed(1)},${y(decay(start, d, ks[seg])).toFixed(1)}`)
    }
  })
  const flat: string[] = []
  for (let d = 0; d <= 10.001; d += 0.1) {
    flat.push(`${flat.length ? 'L' : 'M'}${x(d).toFixed(1)},${y(decay(0, d, ks[0])).toFixed(1)}`)
  }
  const path = main.join(' ')
  const base = flat.join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={styles.curve} role="img" aria-label="不复习时记忆很快衰减；在第 1、3、7 天回想后，遗忘越来越慢。">
      <line x1="20" x2={w - 20} y1={h - 22} y2={h - 22} className={styles.curveAxis} />
      <path d={base} className={styles.curveBase} />
      <path d={path} className={styles.curveMain} />
      {reviews.slice(1).map((d, i) => (
        <g key={d}>
          <circle cx={x(d)} cy={18} r="4.5" className={styles.curveDot} />
          <text x={x(d)} y={h - 6} textAnchor="middle" className={styles.curveLabel}>
            +{[1, 3, 7][i]} 天
          </text>
        </g>
      ))}
      <text x={x(0)} y={h - 6} textAnchor="start" className={styles.curveLabel}>
        学
      </text>
    </svg>
  )
}

const AID_LINE: { ja: string; kana: string; ro: string }[] = [
  { ja: '毎日', kana: 'まいにち', ro: 'mainichi' },
  { ja: '日本語', kana: 'にほんご', ro: 'nihongo' },
  { ja: 'を', kana: '', ro: 'o' },
  { ja: '勉強', kana: 'べんきょう', ro: 'benkyō' },
  { ja: 'します', kana: '', ro: 'shimasu' },
  { ja: '。', kana: '', ro: '' },
]

function AidArt() {
  const [mode, setMode] = useState<'ro' | 'kana' | 'off'>('kana')
  return (
    <div className={styles.aid}>
      <div className={styles.segment} role="radiogroup" aria-label="读音辅助">
        {(
          [
            ['ro', '罗马音'],
            ['kana', '假名'],
            ['off', '关闭'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="radio" aria-checked={mode === id} onClick={() => setMode(id)}>
            {label}
          </button>
        ))}
      </div>
      <p className={styles.aidLine} lang="ja" data-mode={mode}>
        {AID_LINE.map((w, i) => (
          <ruby key={i}>
            {w.ja}
            <rt>{mode === 'ro' ? w.ro : mode === 'kana' ? w.kana : ''}</rt>
          </ruby>
        ))}
      </p>
      <span className={styles.aidHint}>{mode === 'ro' ? '刚起步：罗马音扶一把' : mode === 'kana' ? '中期：只看假名' : '目标：不靠提示'}</span>
    </div>
  )
}

function EvidenceArt() {
  const rows = [
    { label: '正确率', value: 0.92, text: '92%' },
    { label: '反应时间', value: 0.74, text: '1.8 秒' },
    { label: '隔 7 天仍答对', value: 1, text: '是' },
  ]
  return (
    <div className={styles.evidence}>
      {rows.map((r, i) => (
        <div key={r.label} className={styles.evRow}>
          <span>{r.label}</span>
          <div className={styles.evBar}>
            <i style={{ '--v': r.value, '--i': i } as CSSProperties} />
          </div>
          <b>{r.text}</b>
        </div>
      ))}
      <div className={styles.evVerdict}>
        <span lang="ja">入れる</span>
        <em>已掌握</em>
      </div>
    </div>
  )
}

const SONG_LINE: Tok[] = [
  { t: '雨', g: '雨' },
  { t: 'が' },
  { t: '降って', form: '降る', g: '降下' },
  { t: 'も、' },
  { t: '一緒に', g: '一起' },
  { t: '帰ろう', form: '帰る', g: '回去' },
]

function SongArt() {
  return (
    <div className={styles.song}>
      <div className={styles.songPlayer}>
        <div className={styles.songCover} aria-hidden="true">
          <span lang="ja">雨</span>
        </div>
        <div className={styles.songMeta}>
          <b>示例歌词</b>
          <span>
            <i className={styles.eq} aria-hidden="true">
              <i />
              <i />
              <i />
            </i>
            1:24 / 3:58
          </span>
        </div>
      </div>
      <p className={styles.songLine} lang="ja">
        {SONG_LINE.map((t, i) => (
          <span key={i} data-known={Boolean(t.g)}>
            {t.t}
            {t.g && <small>第 {tokDay(t)} 天</small>}
          </span>
        ))}
      </p>
    </div>
  )
}

function ClipArt() {
  return (
    <div className={styles.clip}>
      <div className={styles.clipFrame}>
        <div className={styles.clipSky} aria-hidden="true" />
        <div className={styles.clipHills} aria-hidden="true" />
        <span className={styles.clipBadge}>番剧切片 · 0:07</span>
        <div className={styles.clipSubs}>
          <p lang="ja">
            ちょっと<mark>待って</mark>！
          </p>
          <p>等一下！</p>
        </div>
        <div className={styles.clipBar}>
          <i />
        </div>
      </div>
      <div className={styles.clipTags}>
        <span lang="ja">
          待つ <small>第 {WORD_DAY.get('待つ')} 天</small>
        </span>
        <span lang="ja">
          て形 <small>第 8 天</small>
        </span>
        <span>
          自动生成字幕与知识点
        </span>
      </div>
    </div>
  )
}

function SyncArt() {
  return (
    <div className={styles.sync}>
      <div className={styles.device} data-kind="laptop">
        <span>第 12 天</span>
        <i style={{ width: '57%' }} />
      </div>
      <div className={styles.syncWire} aria-hidden="true">
        <i />
      </div>
      <div className={styles.device} data-kind="phone">
        <span>第 12 天</span>
        <i style={{ width: '57%' }} />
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
    a: '能借助学过的词，独立读懂简短的留言、通知、对话和短篇故事，并自己核对读到的信息。这是一个扎实的阅读起点，不是 N1——我们不会用「几课到 N1」这种话哄你。',
  },
  {
    q: '每天要花多长时间？',
    a: `每一课开头都写明各环节的时间上限，加起来 60 分钟，复习和休息都包含在内，不另加课外任务。到点就停，没做完如实记录。`,
  },
  {
    q: '学习进度存在哪里？',
    a: '默认保存在本机浏览器里，不需要注册就能学；登录后可以在其他设备上恢复进度。',
  },
  {
    q: '歌曲和番剧切片是做什么用的？',
    a: '给已经学过的知识找真实语境。歌词和切片里的词与语法会标出对应课次，是回扣主课程的练习，不是另一条让你分心的平行路线。',
  },
  {
    q: '会一直显示罗马音吗？',
    a: '不会让你一直依赖它。日文都配有假名读音，罗马音可以随着进度逐步关掉。',
  },
]

function FaqList() {
  const [open, setOpen] = useState(0)
  return (
    <div className={styles.faqList}>
      {FAQ.map((f, i) => (
        <div key={f.q} className={styles.faqItem} data-open={open === i}>
          <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
            <span>{f.q}</span>
            <ChevronDown size={18} aria-hidden="true" />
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

export function LandingPage() {
  const pageRef = useRef<HTMLDivElement | null>(null)
  useReveal(pageRef)
  const active = useActiveSection(NAV_IDS)

  const [theme, setTheme] = useState<Theme>(readStoredTheme)
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try {
      localStorage.setItem(THEME_KEY, next)
    } catch {
      /* ignore */
    }
  }

  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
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
    const bg = theme === 'dark' ? '#0f0e0d' : '#f6f2eb'
    if (meta) meta.content = bg
    // keep overscroll / bounce areas in the page colour instead of the app's light background
    root.style.backgroundColor = bg
    document.title = 'Happy Japanese · 21 天，从五十音读到一张日文通知'
    return () => {
      if (meta && prevColor) meta.content = prevColor
      root.style.backgroundColor = prevBg
      document.title = prevTitle
    }
  }, [theme])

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
    <div className={styles.page} data-theme={theme} ref={pageRef}>
      {/* ---------------- Nav ---------------- */}
      <header className={styles.nav} data-scrolled={scrolled}>
        <div className={styles.navInner}>
          <a href="#top" className={styles.brand} aria-label="Happy Japanese 回到顶部">
            <BrandMark />
            <span>
              Happy<b>Japanese</b>
            </span>
          </a>
          <nav className={styles.navLinks} aria-label="页面导航">
            {NAV.map((n) => (
              <a key={n.id} href={`#${n.id}`} data-active={active === n.id}>
                {n.label}
              </a>
            ))}
          </nav>
          <div className={styles.navRight}>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? '切换到浅色' : '切换到深色'}
            >
              {theme === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
            </button>
            <Link to={ctaTo} className={styles.navCta}>
              {ctaLabel} <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main id="top">
        {/* ---------------- Hero ---------------- */}
        <section className={styles.hero}>
          <div className={styles.heroGlow} aria-hidden="true" />
          <div className={styles.heroGrid} aria-hidden="true" />
          {FLOATERS.map((f) => (
            <span
              key={f.ch}
              className={styles.floater}
              lang="ja"
              aria-hidden="true"
              style={{ left: f.x, top: f.y, animationDelay: `${-f.d}s` } as CSSProperties}
            >
              {f.ch}
            </span>
          ))}
          <div className={styles.heroInner}>
            <a href="#route" className={styles.badge}>
              <b>{readingCourseVersion}</b>
              <span>21 天阅读课已全部上线</span>
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
            <h1 className={styles.heroTitle}>
              <span>三周，从五十音</span>
              <span className={styles.heroAccent}>读懂一张日文通知。</span>
            </h1>
            <p className={styles.heroSub}>
              Happy Japanese 是给中文母语者的日语主课程：每天只告诉你学什么，用主动回忆检验是不是真会了，在快忘的时候安排复习。歌和番剧，只用来让你在真实语境里再遇见学过的东西。
            </p>
            <HeroSentence />
            <div className={styles.heroCtas}>
              <Link to={ctaTo} className={styles.solidBtn}>
                {ctaLabel} <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <a href="#demo" className={styles.outlineBtn}>
                先看一节课
              </a>
            </div>
            <ul className={styles.heroFacts}>
              <li>{TOTAL_DAYS} 节课</li>
              <li>{TOTAL_WORDS} 个核心词</li>
              <li>每课 60 分钟上限</li>
              <li>打开浏览器就能学</li>
            </ul>
          </div>
        </section>

        {/* ---------------- Demo ---------------- */}
        <section id="demo" className={styles.section}>
          <div className={styles.sectionHead} data-reveal>
            <span className={styles.eyebrow}>交互示范</span>
            <h2>一节课，就是这样上的。</h2>
            <p>下面是第 {DEMO_DAY} 天的真实片段。可以点开每个环节，亲手答几题。</p>
          </div>
          <LessonDemo />
        </section>

        {/* ---------------- Loop ---------------- */}
        <section id="loop" className={styles.section}>
          <div className={styles.sectionHead} data-reveal>
            <span className={styles.eyebrow}>学习方法</span>
            <h2>六步闭环，学会了才算数。</h2>
            <p>从理解规则到隔几天再考，每一步都留下能检验的证据，而不是「看过了」。</p>
          </div>
          <LearningLoop />
        </section>

        {/* ---------------- Route ---------------- */}
        <section id="route" className={styles.section}>
          <div className={styles.sectionHead} data-reveal>
            <span className={styles.eyebrow}>课程路线</span>
            <h2>四个阶段，一天往前一小步。</h2>
            <p>点任意一天，看那天学什么、有多少新词、要复习哪些旧词。</p>
          </div>
          <CourseRoute completed={completed} activeDay={activeDay} />
        </section>

        {/* ---------------- Features ---------------- */}
        <section id="features" className={styles.section}>
          <div className={styles.sectionHead} data-reveal>
            <span className={styles.eyebrow}>细节</span>
            <h2>为每天坚持一小时而设计。</h2>
            <p>每个功能都只服务于一件事：让今天这一课真的学会。</p>
          </div>
          <div className={styles.bento}>
            <article className={`${styles.card} ${styles.cardWide}`} data-reveal>
              <div className={styles.cardArt}>
                <CurveArt />
              </div>
              <div className={styles.cardText}>
                <h3>在快忘的时候复习</h3>
                <p>每个词学完后隔 1、3、7 天回到队列。比起天天刷熟词，在遗忘边缘回想一次更省时间。</p>
              </div>
            </article>
            <article className={styles.card} data-reveal>
              <div className={styles.cardArt}>
                <AidArt />
              </div>
              <div className={styles.cardText}>
                <h3>读音辅助，可以慢慢拆掉</h3>
                <p>罗马音 → 假名 → 不靠提示。辅助是扶手，不是拐杖。</p>
              </div>
            </article>
            <article className={styles.card} data-reveal>
              <div className={styles.cardArt}>
                <EvidenceArt />
              </div>
              <div className={styles.cardText}>
                <h3>掌握度要有证据</h3>
                <p>正确率、反应时间、隔几天的回忆一起算。点过、看过，都不算。</p>
              </div>
            </article>
            <article className={styles.card} data-reveal>
              <div className={styles.cardArt}>
                <SongArt />
              </div>
              <div className={styles.cardText}>
                <h3>在歌里再遇见</h3>
                <p>歌词里学过的词会标出课次，听歌也是一次复习。</p>
              </div>
            </article>
            <article className={styles.card} data-reveal>
              <div className={styles.cardArt}>
                <SyncArt />
              </div>
              <div className={styles.cardText}>
                <h3>本地优先，换设备接着学</h3>
                <p>不注册也能学，进度存在浏览器；登录后在别的设备恢复。</p>
              </div>
            </article>
            <article className={`${styles.card} ${styles.cardFull}`} data-reveal>
              <div className={styles.cardArt}>
                <ClipArt />
              </div>
              <div className={styles.cardText}>
                <h3>番剧切片，回扣知识点</h3>
                <p>原片自动切成短片段，生成日中字幕，并标出用到了哪一课的词和语法。</p>
              </div>
            </article>
          </div>
        </section>

        {/* ---------------- Principles ---------------- */}
        <section className={styles.section}>
          <div className={styles.manifesto} data-reveal>
            <div className={styles.manifestoHead}>
              <span className={styles.eyebrow}>我们不做的事</span>
              <h2>
                不用彩纸动画，
                <br />
                假装你在进步。
              </h2>
            </div>
            <ul className={styles.nots}>
              <li>
                <s>连续打卡 · 经验值 · 排行榜</s>
                <p>进度只来自回忆和复习的证据，不来自点了几下。</p>
              </li>
              <li>
                <s>「学完 19 课直达 N1」</s>
                <p>21 天的终点写得很清楚：独立读懂留言、通知和短篇故事。</p>
              </li>
              <li>
                <s>一面墙的歌、词、视频，让你自己拼计划</s>
                <p>每次打开只有一个首要动作：今天这一课。</p>
              </li>
            </ul>
          </div>
        </section>

        {/* ---------------- Start ---------------- */}
        <section id="start" className={styles.section}>
          <div className={styles.sectionHead} data-reveal>
            <span className={styles.eyebrow}>快速上手</span>
            <h2>三步，今天就开始。</h2>
            <p>不用下载，不用注册，不用先买教材。</p>
          </div>
          <ol className={styles.steps}>
            <li data-reveal>
              <span className={styles.stepNum}>01</span>
              <h3>打开浏览器</h3>
              <p>手机和电脑都能用，也可以添加到主屏幕，像 App 一样打开。</p>
              <div className={styles.stepArt}>
                <span className={styles.addr}>happy-japanese</span>
              </div>
            </li>
            <li data-reveal>
              <span className={styles.stepNum}>02</span>
              <h3>从第 1 天开始</h3>
              <p>零基础从把平假名认成词起步；学过一点，也建议从头快速过一遍。</p>
              <div className={styles.stepArt}>
                <span className={styles.kanaRow} lang="ja">
                  <i>あ</i>
                  <i>い</i>
                  <i>う</i>
                  <i>え</i>
                  <i>お</i>
                </span>
              </div>
            </li>
            <li data-reveal>
              <span className={styles.stepNum}>03</span>
              <h3>每天一课，到点就停</h3>
              <p>60 分钟里包含复习和休息。没做完如实记录，第二天接着来。</p>
              <div className={styles.stepArt}>
                <span className={styles.timer}>
                  <i />
                  60:00
                </span>
              </div>
            </li>
          </ol>
        </section>

        {/* ---------------- FAQ ---------------- */}
        <section id="faq" className={`${styles.section} ${styles.faqSection}`}>
          <div className={styles.sectionHead} data-reveal>
            <span className={styles.eyebrow}>常见问题</span>
            <h2>开始之前</h2>
          </div>
          <FaqList />
        </section>

        {/* ---------------- Final CTA ---------------- */}
        <section className={styles.final}>
          <div className={styles.finalGlow} aria-hidden="true" />
          <p className={styles.finalJa} lang="ja" aria-hidden="true">
            はじめましょう
          </p>
          <h2>今天，就从第 1 天开始。</h2>
          <p>打开浏览器就能学。一课一小时，三周读懂你的第一张日文通知。</p>
          <div className={styles.heroCtas}>
            <Link to={ctaTo} className={styles.solidBtn}>
              {ctaLabel} <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <a href="#route" className={styles.outlineBtn}>
              看完整路线
            </a>
          </div>
        </section>
      </main>

      {/* ---------------- Footer ---------------- */}
      <footer className={styles.footer}>
        <div className={styles.footerTop}>
          <div className={styles.footerBrand}>
            <a href="#top" className={styles.brand}>
              <BrandMark />
              <span>
                Happy<b>Japanese</b>
              </span>
            </a>
            <p>给中文母语者的日语主课程。可靠、温和、清醒。</p>
          </div>
          <div className={styles.footerCol}>
            <h4>课程</h4>
            <Link to="/course">21 天阅读课</Link>
            <Link to="/learn">拓展练习</Link>
            <Link to="/review">复习</Link>
            <Link to="/vocab">单词速记</Link>
          </div>
          <div className={styles.footerCol}>
            <h4>语境</h4>
            <Link to="/songs">歌曲</Link>
            <Link to="/immersive">短视频</Link>
            <Link to="/notes">原文阅读</Link>
          </div>
          <div className={styles.footerCol}>
            <h4>项目</h4>
            <a href="https://github.com/1930850328/Happy-Japanese" target="_blank" rel="noreferrer">
              GitHub
            </a>
            <Link to="/opus">旧版首页</Link>
            <Link to="/profile">我的</Link>
          </div>
        </div>
        <div className={styles.footerBottom}>
          <span>© 2026 Happy Japanese · {readingCourseVersion}</span>
          <span>课程正文与例句均为原创教学内容</span>
        </div>
      </footer>
    </div>
  )
}
