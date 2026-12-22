import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import type { ReadingGenre } from '../../../generated/content/types.ts'
import type { ReadingLine } from '../../engine/index.ts'

/** 长修饰语：两种样子都留在页面里，用字号过渡做出平滑收拢。 */
function Fold({ modifier, head, folded, onToggle }: { modifier: string; head: string; folded: boolean; onToggle: () => void }) {
  return (
    <span role="button" tabIndex={0} className={`st-fold ${folded ? 'is-folded' : ''}`} aria-expanded={!folded}
      aria-label={folded ? `展开修饰：${modifier}${head}` : `收起修饰，只看${head}`}
      onClick={onToggle}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        onToggle()
      }}>
      <span className="st-fold-mod">{modifier}</span>
      <span className="st-fold-dots">[…的]</span>
      <span className="st-fold-head">{head}</span>
    </span>
  )
}

/** 拆出「A：」这样的说话人，以及漫画对白外层的「」。返回正文在原行里的范围。 */
function speechRange(ja: string, genre: ReadingGenre): { speaker: string; start: number; end: number } {
  const speaker = genre === 'chat' ? (/^([^：「」]{1,4})：/.exec(ja)?.[1] ?? '') : ''
  if (speaker) return { speaker, start: speaker.length + 1, end: ja.length }
  const quoted = genre === 'manga' && ja.startsWith('「') && ja.indexOf('」') === ja.length - 1
  return quoted ? { speaker: '', start: 1, end: ja.length - 1 } : { speaker: '', start: 0, end: ja.length }
}

/** 按体裁排版的原文，自带长修饰语折叠。全部严格按「／」分行。 */
export function PassageView({ genre, lines }: { genre: ReadingGenre; lines: readonly ReadingLine[] }) {
  const keys = lines.flatMap((line, row) => line.folds.map((fold) => `${row}:${fold.start}`))
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
  const allFolded = keys.length > 0 && keys.every((key) => folded.has(key))
  const toggle = (key: string) => {
    const next = new Set(folded)
    if (!next.delete(key)) next.add(key)
    setFolded(next)
  }

  const renderText = (line: ReadingLine, row: number, start: number, end: number): ReactNode[] => {
    const nodes: ReactNode[] = []
    let at = start
    for (const fold of line.folds) {
      const key = `${row}:${fold.start}`
      if (fold.start > at) nodes.push(line.ja.slice(at, fold.start))
      nodes.push(<Fold key={key} modifier={line.ja.slice(fold.start, fold.headStart)} head={fold.head} folded={folded.has(key)} onToggle={() => toggle(key)} />)
      at = fold.end
    }
    if (at < end) nodes.push(line.ja.slice(at, end))
    return nodes
  }

  const speeches = lines.map((line) => speechRange(line.ja, genre))
  const firstSpeaker = speeches.find((speech) => speech.speaker)?.speaker
  return (
    <div className="st-passage">
      {keys.length > 0 && (
        <button type="button" className="st-fold-all" aria-pressed={allFolded} onClick={() => setFolded(allFolded ? new Set() : new Set(keys))}>
          {allFolded ? <ChevronsUpDown size={16} aria-hidden /> : <ChevronsDownUp size={16} aria-hidden />}
          {allFolded ? '展开全部长修饰语' : '折叠全部长修饰语'}
        </button>
      )}
      <article lang="ja" className={`st-genre is-${genre}`}>
        {genre === 'tweet' && <span className="st-avatar" aria-hidden />}
        <div className="st-genre-lines">
          {lines.map((line, row) => {
            const { speaker, start, end } = speeches[row]
            const side = genre === 'chat' ? (speaker && speaker !== firstSpeaker ? 'is-right' : 'is-left') : genre === 'manga' ? (row % 2 ? 'is-right' : 'is-left') : ''
            return (
              <div key={row} className={`st-row ${side}`}>
                {speaker && <span className="st-speaker">{speaker}</span>}
                <p>{renderText(line, row, start, end)}</p>
              </div>
            )
          })}
        </div>
      </article>
    </div>
  )
}
