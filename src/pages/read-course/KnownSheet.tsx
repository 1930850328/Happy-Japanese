import { Volume2, X } from 'lucide-react'
import { useEffect } from 'react'

import { SYLLABUS, kanaRomaji } from '../../data/read-course'
import type { SyllabusItem } from '../../data/read-course'
import { speakJapanese } from '../../lib/speech'
import s from './read.module.css'
import type { ReadProgress } from './store'

function spoken(item: SyllabusItem): string {
  return (
    item.say ??
    item.label
      .replace(/（.*?）/g, '')
      .replace(/〜/g, '')
      .replace(/・/g, '、')
  )
}

/** 「复习已学词」：已经学过的假名、语法和词，点一下听读音。没有任何数字和任务。 */
export function KnownSheet({ progress, onClose }: { progress: ReadProgress; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const learned = SYLLABUS.filter((lesson) => progress.done[lesson.n]).flatMap((lesson) => lesson.items)
  const kana = learned.flatMap((item) => item.kana)
  const grammar = learned.filter((item) => item.kind === 'grammar' || item.kind === 'contraction')
  const words = learned.filter((item) => item.kind === 'kanaWord' || item.kind === 'falseFriend' || item.kind === 'opaque')

  return (
    <div className={s.sheet} role="dialog" aria-modal="true" aria-label="复习已学词">
      <header className={s.sheetHead}>
        <h2>复习已学词</h2>
        <button type="button" className={s.iconBtn} onClick={onClose} aria-label="关闭">
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <div className={s.sheetBody}>
        {learned.length === 0 ? (
          <p className={s.sheetEmpty}>学完第 1 课，这里就会出现你已经认识的假名和词。</p>
        ) : (
          <>
            <p className={s.sheetHint}>想不起来的，点一下听读音。</p>
            <section>
              <h3>假名</h3>
              <div className={s.kanaGrid}>
                {kana.map((ch) => (
                  <button key={ch} type="button" onClick={() => speakJapanese(ch)} aria-label={`${ch}，读 ${kanaRomaji(ch)}`}>
                    <b lang="ja">{ch}</b>
                    <span>{kanaRomaji(ch)}</span>
                  </button>
                ))}
              </div>
            </section>
            <KnownList title="助词与语法" items={grammar} />
            <KnownList title="词" items={words} />
          </>
        )}
      </div>
    </div>
  )
}

function KnownList({ title, items }: { title: string; items: SyllabusItem[] }) {
  if (!items.length) return null
  return (
    <section>
      <h3>{title}</h3>
      <ul className={s.knownList}>
        {items.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => speakJapanese(spoken(item))} aria-label={`听「${item.label}」的读音`}>
              <b lang="ja">{item.label}</b>
              <span>{item.gloss}</span>
              <Volume2 size={15} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
