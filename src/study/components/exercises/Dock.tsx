import { Check, RotateCcw } from 'lucide-react'
import { use, useEffect, useRef, type ReactNode } from 'react'

import { useHotkeys } from '../../hooks/useHotkeys.ts'
import { prefersReducedMotion } from '../../ui/feel.ts'
import { WrongNote } from './wrongNote.ts'

/** 刚出现的按钮先不响应，免得连点两下跳过下一屏。 */
const GUARD_MS = 280

/** 拇指区主按钮。enter：桌面上按回车等于点它（焦点在别的按钮上时不抢）。 */
export function DockButton({ onClick, disabled, enter = false, tone = 'primary', children }: {
  onClick: () => void
  disabled?: boolean
  enter?: boolean
  tone?: 'primary' | 'plain'
  children: ReactNode
}) {
  const shownAt = useRef(0)
  useEffect(() => {
    shownAt.current = performance.now()
  }, [])
  const press = () => {
    if (performance.now() - shownAt.current >= GUARD_MS) onClick()
  }
  useHotkeys((key) => {
    const active = document.activeElement
    if (!enter || key !== 'Enter' || (active && active !== document.body && !active.matches(':disabled'))) return false
    press()
    return true
  })
  return (
    <button type="button" className={`st-btn is-${tone}`} disabled={disabled} onClick={press}>
      {children}
    </button>
  )
}

export function Dock({ children }: { children: ReactNode }) {
  return <div className="st-dock"><div className="st-dock-inner">{children}</div></div>
}

/** 答完之后的底栏：结论一句话 + 继续。 */
export function ResultDock({ correct, title, children, onNext }: { correct: boolean; title?: string; children?: ReactNode; onNext: () => void }) {
  const note = use(WrongNote)
  return (
    <div className={`st-dock ${correct ? 'is-correct' : 'is-wrong'}`}>
      <div className="st-dock-inner">
        <div className="st-verdict" role="status">
          <span className="st-verdict-icon" aria-hidden>{correct ? <Check size={18} strokeWidth={3} /> : <RotateCcw size={16} strokeWidth={2.6} />}</span>
          <div>
            <strong>{title ?? (correct ? '对了' : note ? '这个还不稳' : '记一下，过会儿还会遇到')}</strong>
            {children && <p>{children}</p>}
            {!correct && note && <p>{note}</p>}
          </div>
        </div>
        <DockButton enter onClick={onNext}>继续</DockButton>
      </div>
    </div>
  )
}

/** 揭晓卡：出现时滚到看得见的位置。 */
export function Reveal({ tone = 'plain', title, children }: { tone?: 'plain' | 'amber'; title?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [])
  return (
    <section ref={ref} className={`st-reveal is-${tone}`}>
      {title && <h3>{title}</h3>}
      {children}
    </section>
  )
}
