import '@fontsource/noto-serif-jp/500.css'
import '../study.css'

import { BookOpenText, GraduationCap, Library } from 'lucide-react'
import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'

import { useStudyStore } from '../hooks/useStudyStore.ts'

const NAV = [
  { to: '/study', label: '学习', icon: GraduationCap },
  { to: '/study/reader', label: '真文', icon: BookOpenText },
  { to: '/study/library', label: '图鉴', icon: Library },
]

/** 全部 /study 页面的外壳：隔离样式的根节点、底部导航、存档失败提示。 */
export function StudyShell({ children, nav = true }: { children: ReactNode; nav?: boolean }) {
  const ready = useStudyStore((state) => state.ready)
  const saveFailed = useStudyStore((state) => state.saveFailed)
  return (
    <div className={`st-root ${nav ? 'has-nav' : ''}`} lang="zh-CN">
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
