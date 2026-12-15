import { ArrowRight, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'

import { HIRA_ORIGIN, ITEM_BY_ID, KANA_BASE_OF, isAllKana, kanaRomaji, toRomaji } from '../../data/read-course'
import type { Card, LessonContent, SyllabusItem } from '../../data/read-course'
import { speakJapanese } from '../../lib/speech'
import { CheckBlock } from './CheckBlock'
import { JaLine } from './JaLine'
import s from './read.module.css'

type Phase = 'guess' | 'reveal' | 'check'

/** 把条目写法整理成能朗读、能标罗马字的纯文本。 */
function spokenForm(item: SyllabusItem): string {
  return item.label
    .replace(/（.*?）/g, '')
    .replace(/〜/g, '')
    .replace(/・/g, '、')
}

function romajiOf(item: SyllabusItem): string | undefined {
  if (item.romaji) return item.romaji
  const parts = item.label
    .replace(/（.*?）/g, '')
    .split('・')
    .map((part) => part.replace(/〜/g, ''))
  if (!parts.every((part) => isAllKana(part))) return undefined
  return parts.map((part) => toRomaji(part)).join(' · ')
}

function kanaHook(ch: string): string {
  const origin = HIRA_ORIGIN[ch]
  if (origin) return `来自「${origin}」`
  const base = KANA_BASE_OF[ch]
  if (!base) return ''
  return 'っゃゅょ'.includes(ch) ? `小号的 ${base}` : `${base} 加两点`
}

/**
 * 今日新知：一次只看一个。
 * 先在一句其余全认识的话里猜 → 点一下揭晓 → 马上做 1–2 个小判断确认真懂了。
 */
export function StepCards({ lesson, onFinish }: { lesson: LessonContent; onFinish: () => void }) {
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>('guess')
  const [checkIndex, setCheckIndex] = useState(0)
  const [result, setResult] = useState<boolean | null>(null)

  const card: Card = lesson.cards[index]
  const item = ITEM_BY_ID[card.item]
  const lastCheck = checkIndex >= card.checks.length - 1
  const lastCard = index >= lesson.cards.length - 1

  const advance = () => {
    setResult(null)
    if (!lastCheck) {
      setCheckIndex((value) => value + 1)
      return
    }
    if (lastCard) {
      onFinish()
      return
    }
    setIndex((value) => value + 1)
    setCheckIndex(0)
    setPhase('guess')
  }

  // 答对：清脆确认后自动进入下一个，不用再点一次。
  useEffect(() => {
    if (result !== true) return
    const timer = window.setTimeout(advance, 750)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, index, checkIndex])

  const romaji = romajiOf(item)

  return (
    <div className={s.step} data-step="cards">
      <div className={s.cardHead}>
        <p className={s.eyebrow}>今日新知</p>
        <p className={s.counter} data-testid="card-counter">
          {index + 1} / {lesson.cards.length}
        </p>
      </div>
      <div className={s.dots} aria-hidden="true">
        {lesson.cards.map((entry, dot) => (
          <i key={entry.item} data-on={dot <= index || undefined} />
        ))}
      </div>

      <section className={s.card} key={card.item} data-card={card.item} data-phase={phase}>
        {phase === 'guess' ? (
          <>
            <p className={s.cardPrompt}>划线的地方是今天的新东西。先猜猜这句话的意思：</p>
            <p className={s.cardSentence} data-gloss-frame>
              <JaLine ja={card.guess.ja} focus={card.item} size="big" track={false} />
            </p>
            <button type="button" className={s.primary} onClick={() => setPhase('reveal')} data-testid="reveal">
              猜好了，看答案
            </button>
          </>
        ) : null}

        {phase === 'reveal' ? (
          <>
            <div className={s.revealTop}>
              <span className={s.revealLabel} lang="ja">
                {item.label}
              </span>
              <div className={s.revealSide}>
                {romaji ? <span className={s.romajiTag}>{romaji}</span> : null}
                <button type="button" className={s.speak} aria-label={`听「${item.label}」的读音`} onClick={() => speakJapanese(item.say ?? spokenForm(item))}>
                  <Volume2 size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
            <p className={s.plainGloss}>{card.plain}</p>
            {item.kana.length ? (
              <ul className={s.kanaHooks}>
                {item.kana.map((ch) => (
                  <li key={ch}>
                    <b lang="ja">{ch}</b>
                    <span>{kanaRomaji(ch)}</span>
                    <em>{kanaHook(ch)}</em>
                  </li>
                ))}
              </ul>
            ) : null}
            {card.hook ? <p className={s.hook}>{card.hook}</p> : null}
            <div className={s.revealSentence} data-gloss-frame>
              <p>
                <JaLine ja={card.guess.ja} focus={card.item} track={false} />
              </p>
              <p className={s.zh}>{card.guess.zh}</p>
            </div>
            <button type="button" className={s.primary} onClick={() => setPhase('check')} data-testid="to-check">
              懂了，试一下
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </>
        ) : null}

        {phase === 'check' ? (
          <>
            <p className={s.cardPrompt}>
              <span lang="ja" className={s.miniLabel}>
                {item.label}
              </span>
              {card.plain}
            </p>
            <CheckBlock key={`${card.item}:${checkIndex}`} check={card.checks[checkIndex]} compact onDone={setResult} />
            {result === false ? (
              <button type="button" className={s.primary} onClick={advance} data-testid="check-next">
                知道了，继续
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  )
}
