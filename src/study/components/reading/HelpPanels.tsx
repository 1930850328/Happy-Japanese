import type { ReadingLine } from '../../engine/index.ts'
import { rubyParts } from '../../ui/kanaRuby.ts'
import { Ja } from '../common.tsx'

/** 逐行对照：还原层或译文。 */
export function LinePanel({ title, lines, ja = false }: { title: string; lines: readonly string[]; ja?: boolean }) {
  return (
    <section className="st-help">
      <h3>{title}</h3>
      {lines.map((line, index) => (ja ? <Ja as="p" key={index}>{line}</Ja> : <p key={index}>{line}</p>))}
    </section>
  )
}

/** 断好句，并给假名标上读音；汉字不标。 */
export function KanaBreakdown({ lines }: { lines: readonly ReadingLine[] }) {
  return (
    <section className="st-help">
      <h3>断句和假名读音</h3>
      {lines.map((line, index) => (
        <Ja as="p" key={index} className="st-ruby-line">
          {line.segments.map((segment) => (
            <span key={segment.index} className={segment.clickable ? 'st-chunk' : ''}>
              {rubyParts(segment).map((part, at) => (part.romaji ? <ruby key={at}>{part.text}<rt>{part.romaji}</rt></ruby> : <span key={at}>{part.text}</span>))}
            </span>
          ))}
        </Ja>
      ))}
    </section>
  )
}
