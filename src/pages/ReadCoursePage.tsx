import { useEffect } from 'react'
import { Navigate, useParams } from 'react-router-dom'

import { PLAYABLE_LESSONS, lessonContent } from '../data/read-course'
import { Home } from './read-course/Home'
import { LessonPlayer, WarmupPlayer } from './read-course/LessonPlayer'
import s from './read-course/read.module.css'
import { useProgress } from './read-course/store'

const PAPER = { day: '#FAF8F4', night: '#171614' } as const

/**
 * 「日语只读课」：/read 首页、/read/:lesson 上课、/read/warmup 热身。
 * 独立全屏，不挂旧站的导航栏。
 */
export function ReadCoursePage() {
  const { lesson: param } = useParams()
  const progress = useProgress()

  // 让整页（包括滚动回弹露出的底色）跟着日间 / 夜间走，离开时还原。
  useEffect(() => {
    const root = document.documentElement
    const previousBackground = root.style.background
    const previousTitle = document.title
    root.style.background = PAPER[progress.theme]
    document.title = '日语只读课 · 60 课看懂生肉'
    return () => {
      root.style.background = previousBackground
      document.title = previousTitle
    }
  }, [progress.theme])

  let view
  if (param === undefined) {
    view = <Home progress={progress} />
  } else if (param === 'warmup') {
    view = Object.keys(progress.done).length ? <WarmupPlayer /> : <Navigate replace to="/read" />
  } else {
    const n = Number(param)
    const lesson = Number.isInteger(n) && n >= 1 && n <= PLAYABLE_LESSONS ? lessonContent(n) : undefined
    view = lesson ? <LessonPlayer key={n} lesson={lesson} /> : <Navigate replace to="/read" />
  }

  return (
    <div className={s.root} data-theme={progress.theme}>
      {view}
    </div>
  )
}
