import '@fontsource/noto-serif-jp/500.css'
import '../study.css'

import { BookOpenText, GraduationCap, Library } from 'lucide-react'
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'

import { useStudyStore } from '../hooks/useStudyStore.ts'
import { isCrossfading, pageArrived } from '../ui/crossfade.ts'
import { listenForTaps } from '../ui/feel.ts'
import { NavLink } from './Link.tsx'

const NAV = [
  { to: '/study', label: '学习', icon: GraduationCap },
  { to: '/study/reader', label: '真文', icon: BookOpenText },
  { to: '/study/library', label: '图鉴', icon: Library },
]

/** 全部 /study 页面的外壳：隔离样式的根节点、底部导航、存档失败提示、按钮手感。 */
export function StudyShell({ children, nav = true }: { children: ReactNode; nav?: boolean }) {
  useEffect(listenForTaps, [])
  const { key } = useLocation()
  useLayoutEffect(() => { pageArrived() }, [key])
  // 后退键、旧浏览器走不了交叉淡化，就只淡入。
  const [fadeIn] = useState(() => !isCrossfading())
  const ready = useStudyStore((state) => state.ready)
  const saveFailed = useStudyStore((state) => state.saveFailed)
  return (
    <div className={`st-root ${nav ? 'has-nav' : ''} ${fadeIn ? 'is-arriving' : ''}`} lang="zh-CN">
      {saveFailed && <p className="st-save-warning" role="status">进度没能存到这台设备上，关掉页面后可能会丢。</p>}
      {ready ? children : <p className="st-loading">正在打开…</p>}
      {nav && (
        <nav className="st-nav" aria-label="主导航">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end>
              <Icon size={20} aria-hidden />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  )
}
