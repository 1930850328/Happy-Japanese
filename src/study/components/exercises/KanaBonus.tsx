import type { RealJapaneseEgg } from '../../engine/index.ts'
import { Ja, SpeakButton } from '../common.tsx'
import { Dock, DockButton } from './Dock.tsx'

export function KanaBonus({ egg, onNext }: { egg: RealJapaneseEgg; onNext: () => void }) {
  return (
    <>
      <div className="st-body is-centered">
        <p className="st-prompt is-strong">用刚学会的假名，你已经能读懂这个真实的日文词</p>
        <article className="st-paper st-egg">
          <span className="st-seal" lang="ja" aria-hidden>読<br />了</span>
          <h2>{egg.titleZh}</h2>
          <Ja serif as="div" className="st-egg-word">{egg.surface}</Ja>
          <p className="st-egg-meaning">{egg.meaningZh}</p>
          <SpeakButton text={egg.surface} />
          <p className="st-fine">{egg.noteZh}</p>
        </article>
      </div>
      <Dock><DockButton enter onClick={onNext}>收下，看看今天的成果</DockButton></Dock>
    </>
  )
}
