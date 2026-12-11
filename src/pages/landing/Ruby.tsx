import type { Part } from './content'

/** Japanese text with furigana that can fade out without shifting the line. */
export function Ruby({ parts, show = true }: { parts: Part[]; show?: boolean }) {
  return (
    <>
      {parts.map((p, i) =>
        typeof p === 'string' ? (
          <span key={i}>{p}</span>
        ) : (
          <ruby key={i}>
            {p[0]}
            <rt data-on={show}>{p[1]}</rt>
          </ruby>
        ),
      )}
    </>
  )
}
