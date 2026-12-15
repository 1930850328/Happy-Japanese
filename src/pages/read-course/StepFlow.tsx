import { ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { CheckBlock } from './CheckBlock'
import type { FlowUnit } from './engine'
import { JaLine } from './JaLine'
import s from './read.module.css'

type StepFlowProps = {
  eyebrow: string
  lead: string
  units: FlowUnit[]
  cta: string
  onFinish: () => void
}

/**
 * 温故 / 热身：顺着往下读的一小段连续剧情。
 * 不逐句考；只在少数几句后面停一下，做一个二选一。答完，后面的句子自动接上。
 */
export function StepFlow({ eyebrow, lead, units, cta, onFinish }: StepFlowProps) {
  const [answered, setAnswered] = useState<Record<string, boolean>>({})
  const rootRef = useRef<HTMLDivElement>(null)

  const gate = units.findIndex((unit) => unit.check && !(unit.key in answered))
  const visible = gate === -1 ? units.length : gate + 1
  const finished = gate === -1
  const answeredCount = Object.keys(answered).length

  useEffect(() => {
    if (answeredCount === 0) return
    const target = rootRef.current?.querySelector<HTMLElement>('[data-flow-tail]')
    target?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [answeredCount])

  return (
    <div className={s.step} ref={rootRef} data-step="review">
      <p className={s.eyebrow}>{eyebrow}</p>
      <p className={s.lead}>{lead}</p>
      <div className={s.flow}>
        {units.slice(0, visible).map((unit, index) => (
          <div key={unit.key} className={s.flowUnit} data-unit data-patched={unit.patched || undefined} data-flow-tail={index === visible - 1 || undefined}>
            <p className={s.flowLine}>
              {unit.who ? <span className={s.flowWho}>{unit.who}</span> : null}
              <JaLine ja={unit.line.ja} />
              {unit.patched ? <span className={s.patchTag}>再看一眼</span> : null}
            </p>
            {unit.check ? (
              <CheckBlock check={unit.check} hideJa onDone={(correct) => setAnswered((prev) => ({ ...prev, [unit.key]: correct }))} />
            ) : null}
          </div>
        ))}
      </div>
      {finished ? (
        <div className={s.stepFoot}>
          <button type="button" className={s.primary} onClick={onFinish} data-testid="step-next">
            {cta}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <p className={s.flowMore} aria-hidden="true">
          选一个，故事接着往下
        </p>
      )}
    </div>
  )
}
