import { ArrowRight, BookOpen, Check, CircleHelp, Moon, Sun } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { PLAYABLE_LESSONS, SEASONS, SYLLABUS } from '../../data/read-course'
import { COVERAGE_BASE, COVERAGE_TARGET, TOTAL_POINTS, coverage, daysAway, lessonsDoneToday, masteredPoints, nextLesson } from './engine'
import { KnownSheet } from './KnownSheet'
import s from './read.module.css'
import { setTheme } from './store'
import type { ReadProgress } from './store'

/** 首页：一张“今天学这课”的大卡片 + 3 季 60 课地图。 */
export function Home({ progress }: { progress: ReadProgress }) {
  const [now] = useState(() => Date.now())
  const [wide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1100px)').matches)
  const [sheet, setSheet] = useState(false)
  const [explain, setExplain] = useState(false)

  const next = nextLesson(progress)
  const away = daysAway(progress, now)
  const hasDone = Object.keys(progress.done).length > 0
  const needWarmup = hasDone && away !== null && away >= 3
  const today = lessonsDoneToday(progress, now)
  const resuming = Boolean(next && progress.resume?.lesson === next && progress.resume.step > 0)
  const night = progress.theme === 'night'

  return (
    <div className={s.home}>
      <header className={s.homeTop}>
        <Link to="/" className={s.brand}>
          Happy Japanese
        </Link>
        <div className={s.homeTools}>
          <button type="button" className={s.textBtn} onClick={() => setSheet(true)}>
            <BookOpen size={16} aria-hidden="true" />
            复习已学词
          </button>
          <button type="button" className={s.iconBtn} onClick={() => setTheme(night ? 'day' : 'night')} aria-label={night ? '切换到日间模式' : '切换到夜间模式'} data-testid="theme-toggle">
            {night ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
          </button>
        </div>
      </header>

      <main className={s.homeMain}>
        <div className={s.homeSide}>
          <h1 className={s.homeTitle}>
            日语只读课{' '}
            <span>
              <i aria-hidden="true">· </i>60 课看懂生肉
            </span>
          </h1>
          <p className={s.progressLine} data-testid="progress-line">
            已掌握核心项 <b>{masteredPoints(progress)}</b> / {TOTAL_POINTS} · 日常日推覆盖率 <b>{coverage(progress)}%</b>
            <button type="button" className={s.helpBtn} onClick={() => setExplain((value) => !value)} aria-expanded={explain} aria-label="这两个数字是怎么算的">
              <CircleHelp size={15} aria-hidden="true" />
            </button>
          </p>
          {explain ? (
            <p className={s.explain}>
              覆盖率是估算：日常日推里大约 {COVERAGE_BASE}% 是你本来就认识的汉字词；剩下的假名、助词和语法，每学会一个，就按它在日文里出现的多少算进去。60 课学完约 {COVERAGE_TARGET}%，其余是不常见的生词，到时候点一下就能查。
            </p>
          ) : null}

          {needWarmup ? (
            <section className={s.warm} data-testid="warmup-hint">
              <p>隔了几天，先花 3 分钟热身回顾</p>
              <Link to="/read/warmup" className={s.warmBtn}>
                开始回顾
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </section>
          ) : null}

          {next ? (
            <section className={s.hero} data-testid="hero">
              <p className={s.heroMeta}>
                第 {next} 课 <i aria-hidden="true">·</i> 约 {next === 1 ? 8 : 10} 分钟
              </p>
              <h2 className={s.heroTitle}>《{SYLLABUS[next - 1].title}》</h2>
              <p className={s.heroTheme}>{SYLLABUS[next - 1].theme}</p>
              <Link to={`/read/${next}`} className={s.primary} data-testid="start-lesson">
                {resuming ? '继续学习' : '开始学习'}
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
              {today >= 2 ? <p className={s.footHint}>今天已经学了 {today} 课。每天 1–2 课刚刚好，明天再来也不迟。</p> : null}
            </section>
          ) : (
            <section className={s.hero} data-testid="hero">
              <p className={s.heroMeta}>前 {PLAYABLE_LESSONS} 课已全部学完</p>
              <h2 className={s.heroTitle}>第 16 课正在制作</h2>
              <p className={s.heroTheme}>做好之后会直接出现在下面的地图里。这段时间，可以把学过的课再读一遍。</p>
              <Link to="/read/warmup" className={s.primary}>
                读一遍上一集
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </section>
          )}

        </div>

        <section className={s.map} aria-label="60 课地图">
          {SEASONS.map((season) => (
            <details key={season.n} className={s.season} open={wide || season.n === 1 || undefined}>
              <summary>
                <span className={s.seasonName}>{season.name}</span>
                <span className={s.seasonRange}>
                  第 {season.from}–{season.to} 课
                </span>
              </summary>
              <p className={s.seasonCan}>学完能读：{season.canRead}</p>
              <ol className={s.lessons}>
                {SYLLABUS.filter((lesson) => lesson.season === season.n).map((lesson) => {
                  const done = Boolean(progress.done[lesson.n])
                  const body = (
                    <>
                      <span className={s.lessonNo}>{done ? <Check size={14} aria-label="已学完" /> : lesson.n}</span>
                      <span className={s.lessonText}>
                        <b>{lesson.title}</b>
                        <span>{lesson.theme}</span>
                      </span>
                      {lesson.playable ? null : <span className={s.previewTag}>预告</span>}
                    </>
                  )
                  return (
                    <li key={lesson.n}>
                      {lesson.playable ? (
                        <Link to={`/read/${lesson.n}`} className={s.lessonRow} data-state={done ? 'done' : lesson.n === next ? 'next' : 'open'} data-testid={`lesson-${lesson.n}`}>
                          {body}
                        </Link>
                      ) : (
                        <div className={s.lessonRow} data-state="preview" data-testid={`lesson-${lesson.n}`}>
                          {body}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ol>
            </details>
          ))}
        </section>
      </main>

      {sheet ? <KnownSheet progress={progress} onClose={() => setSheet(false)} /> : null}
    </div>
  )
}
