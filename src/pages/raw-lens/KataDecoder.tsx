import { ArrowRight, X } from 'lucide-react'
import { useCallback, useEffect, useState, type CSSProperties } from 'react'

import { romajiParts } from './kana'
import { CONFUSABLES, DECODE_GROUPS, type ConfusableGlyph, type DecodeWord } from './kataDecode'
import { learnKatakana } from './store'
import s from './lens.module.css'

type KataDecoderProps = {
  /** finished = 5 组和易混字形都看完了。 */
  onClose: (finished: boolean) => void
}

function WordRow({ entry, open, onToggle }: { entry: DecodeWord; open: boolean; onToggle: () => void }) {
  return (
    <li>
      <button type="button" className={s.kdRow} aria-expanded={open} onClick={onToggle}>
        <span className={s.kdCells} lang="ja">
          {romajiParts(entry.word).map((part, index) => (
            <span key={index} className={s.kdCell}>
              <span className={s.kdKana}>{part.kana}</span>
              <span className={s.kdRoma} aria-hidden={!open}>
                {open ? part.romaji : ''}
              </span>
            </span>
          ))}
        </span>
        <span className={s.kdAnswer}>
          {open ? (
            <>
              {entry.source} <span className={s.noteArrow}>→</span> <b>{entry.zh}</b>
            </>
          ) : (
            '先猜，再点开'
          )}
        </span>
      </button>
    </li>
  )
}

/** 一枚易混字：笔画骨架 + 关键一笔的走向箭头。纯 SVG，没有任何声音。 */
function GlyphCard({ glyph, markerId }: { glyph: ConfusableGlyph; markerId: string }) {
  return (
    <figure className={s.kdGlyph}>
      <svg viewBox="0 0 100 100" role="img" aria-label={`${glyph.kana} 的笔画走向`}>
        {glyph.strokes.map((stroke, index) => (
          <path
            key={index}
            d={stroke.d}
            className={stroke.key ? s.kdStrokeKey : s.kdStroke}
            markerEnd={stroke.key ? `url(#${markerId})` : undefined}
          />
        ))}
      </svg>
      <figcaption>
        <b lang="ja">{glyph.kana}</b>
        <span className={s.romaji}>{glyph.romaji}</span>
        <span className={s.kdTip}>{glyph.tip}</span>
      </figcaption>
    </figure>
  )
}

const LAST_GROUP = DECODE_GROUPS.length - 1

/**
 * 片假名 30 词无声破译：先默读猜，点一下逐字反推；最后一屏是易混字形对照。
 * 没有音频、没有打分，过完一组就把这组词写进已知图谱。
 */
export function KataDecoder({ onClose }: KataDecoderProps) {
  /** 0–4 = 五组词，5 = 易混字形。 */
  const [step, setStep] = useState(0)
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())

  const onConfusables = step > LAST_GROUP
  const group = DECODE_GROUPS[Math.min(step, LAST_GROUP)]

  const advance = useCallback(() => {
    if (step > LAST_GROUP) {
      learnKatakana([], true)
      onClose(true)
      return
    }
    learnKatakana(
      DECODE_GROUPS[step].words.map((entry) => `k:${entry.word}`),
      false,
    )
    setStep(step + 1)
  }, [onClose, step])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose(false)
      else if (event.key === 'ArrowRight' && !(event.target instanceof HTMLElement && event.target.closest('button'))) advance()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [advance, onClose])

  const toggle = (word: string) =>
    setOpened((current) => {
      const next = new Set(current)
      if (next.has(word)) next.delete(word)
      else next.add(word)
      return next
    })

  const progress = { '--p': `${Math.round((step / (LAST_GROUP + 1)) * 100)}%` } as CSSProperties

  return (
    <div className={s.kd} role="dialog" aria-modal="true" aria-label="片假名 30 词破译">
      <header className={s.iceTop}>
        <span
          className={s.iceProgress}
          style={progress}
          role="progressbar"
          aria-label="破译进度"
          aria-valuemin={0}
          aria-valuemax={LAST_GROUP + 1}
          aria-valuenow={step}
        >
          <i />
        </span>
        <button type="button" className={s.iconBtn} aria-label="关闭片假名破译" onClick={() => onClose(false)}>
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      {onConfusables ? (
        <section className={s.kdBody} key="confusables">
          <p className={s.iceEyebrow}>最后一屏 · 四组长得像的字</p>
          <h1 className={s.kdTitle}>看深色那一笔往哪走。</h1>
          <svg className={s.morphDefs} width="0" height="0" aria-hidden="true" focusable="false">
            <defs>
              <marker
                id="kd-arrow"
                viewBox="0 0 10 10"
                refX="6"
                refY="5"
                markerUnits="userSpaceOnUse"
                markerWidth="16"
                markerHeight="16"
                orient="auto"
              >
                <path d="M0 0 L10 5 L0 10 Z" fill="currentColor" />
              </marker>
            </defs>
          </svg>
          <ul className={s.kdSets}>
            {CONFUSABLES.map((set) => (
              <li key={set.title} className={s.kdSet}>
                <span className={s.blockLabel} lang="ja">
                  {set.title}
                </span>
                <div className={s.kdGlyphs}>
                  {set.glyphs.map((glyph) => (
                    <GlyphCard key={glyph.kana} glyph={glyph} markerId="kd-arrow" />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className={s.kdBody} key={step}>
          <p className={s.iceEyebrow}>
            片假名破译 · 第 {step + 1} / {DECODE_GROUPS.length} 组 · {group.title}
          </p>
          <h1 className={s.kdTitle}>{step === 0 ? '这些词你早就认识，只是换了层皮。' : '心里读一遍，猜它是什么。'}</h1>
          <ul className={s.kdList}>
            {group.words.map((entry) => (
              <WordRow key={entry.word} entry={entry} open={opened.has(entry.word)} onToggle={() => toggle(entry.word)} />
            ))}
          </ul>
        </section>
      )}

      <footer className={s.iceFoot}>
        <button type="button" className={s.primary} onClick={advance}>
          {onConfusables ? '破译完了，回去看生肉' : step === LAST_GROUP ? '最后看四组易混字形' : '下一组'}
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </footer>
    </div>
  )
}
