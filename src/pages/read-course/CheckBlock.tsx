import { Check as CheckIcon } from 'lucide-react'
import { useState } from 'react'

import { ITEM_BY_ID, jaText } from '../../data/read-course'
import type { Check } from '../../data/read-course'
import { cardOf } from './engine'
import { JaLine } from './JaLine'
import s from './read.module.css'
import { recordAnswer } from './store'

type CheckBlockProps = {
  check: Check
  /** 温故里题目紧跟在句子后面，不再重复显示日文。 */
  hideJa?: boolean
  /** 答完（无论对错）后通知外层；correct 表示是否答对。 */
  onDone: (correct: boolean) => void
  /** 答对后是否自动继续（新知卡片里用）。 */
  compact?: boolean
}

/** 二选一的轻判断：答对清脆确认；答错原地一行点破，并悄悄记入个人补漏。 */
export function CheckBlock({ check, hideJa, onDone, compact }: CheckBlockProps) {
  const [picked, setPicked] = useState<0 | 1 | null>(null)
  const [tips, setTips] = useState<string[]>([])
  const answered = picked !== null
  const correct = picked === check.answer

  const choose = (index: 0 | 1) => {
    if (answered) return
    const right = index === check.answer
    setPicked(index)
    setTips(recordAnswer(check.items, right))
    onDone(right)
  }

  return (
    <div className={s.check} data-check data-q={check.q} data-state={answered ? (correct ? 'right' : 'wrong') : 'open'} data-compact={compact || undefined}>
      {check.kind === 'meaning' && check.ja && !hideJa ? (
        <p className={s.checkJa}>
          <JaLine ja={check.ja} size="big" />
        </p>
      ) : null}
      <p className={s.checkQ}>{check.q}</p>
      <div className={s.options} data-kind={check.kind}>
        {check.options.map((option, index) => {
          const isAnswer = index === check.answer
          const state = !answered ? 'idle' : isAnswer ? 'answer' : picked === index ? 'missed' : 'dim'
          return (
            <button
              key={index}
              type="button"
              className={s.option}
              data-option={index}
              data-state={state}
              lang={check.kind === 'pick' ? 'ja' : undefined}
              disabled={answered}
              onClick={() => choose(index as 0 | 1)}
            >
              <span>{check.kind === 'pick' ? jaText(option) : option}</span>
              {answered && isAnswer ? <CheckIcon size={16} aria-hidden="true" /> : null}
            </button>
          )
        })}
      </div>
      <div aria-live="polite">
        {answered && correct ? <p className={s.fbRight}>对了。</p> : null}
        {answered && !correct ? (
          <p className={s.fbWrong} data-why>
            {check.why}
          </p>
        ) : null}
        {tips.map((id) => (
          <ConfuseTip key={id} itemId={id} />
        ))}
      </div>
    </div>
  )
}

/** 同一项错满 3 次：给一张极简的形近对比。 */
function ConfuseTip({ itemId }: { itemId: string }) {
  const item = ITEM_BY_ID[itemId]
  const card = cardOf(itemId)
  if (!item) return null
  const confuse = card?.confuse
  return (
    <div className={s.confuse} data-confuse>
      <p className={s.confuseTitle}>这个容易混，放在一起看一眼</p>
      <div className={s.confusePair} lang="ja">
        <b>{item.label}</b>
        {confuse ? (
          <>
            <i aria-hidden="true">↔</i>
            <b>{confuse.other}</b>
          </>
        ) : null}
      </div>
      <p className={s.confuseTip}>{confuse?.tip ?? `${item.label}＝${card?.plain ?? item.gloss}`}</p>
    </div>
  )
}
