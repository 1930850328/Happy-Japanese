import { ArrowRight, ChevronDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import type { KanaScript } from '../../../generated/content/types.ts'
import { contentRepo as repo, type LevelCounts, type StationStats } from '../../engine/index.ts'
import { useDashboardStats } from '../../hooks/useStudyStore.ts'
import { KANA_DRILLS, READING_LEVELS, TIER_LABEL, TIERS } from '../../ui/labels.ts'
import { sessionUrl } from '../../ui/sessionParams.ts'
import { Ja, ProgressLine } from '../common.tsx'

/** 一站里能自由挑选的全部内容。 */
export function StationPicker({ stationId, nextGroupId }: { stationId: StationStats['id']; nextGroupId?: string }) {
  switch (stationId) {
    case 'hiragana': return <KanaGroups script="hiragana" nextGroupId={nextGroupId} />
    case 'kana_all': return <KanaGroups script="katakana" nextGroupId={nextGroupId} />
    case 'skeleton': return <SkeletonGroups />
    case 'reading': return <WordsAndPassages />
  }
}

/** 一行一个单元：整行直接开练。 */
function UnitRow({ counts, to, glyph, title, note, side }: { counts: LevelCounts; to: string; glyph: string; title: string; note: ReactNode; side?: ReactNode }) {
  return (
    <li className="st-unit">
      <div className="st-unit-row">
        <Link to={to} className="st-unit-main">
          <Ja serif className="st-unit-glyph">{glyph}</Ja>
          <span className="st-unit-text"><b>{title}</b><span>{note}</span><ProgressLine counts={counts} label={title} /></span>
          {!side && <ArrowRight size={18} aria-hidden />}
        </Link>
        {side}
      </div>
    </li>
  )
}

function KanaGroups({ script, nextGroupId }: { script: KanaScript; nextGroupId?: string }) {
  const { kanaGroups } = useDashboardStats()
  const [open, setOpen] = useState<string | null>(null)
  return (
    <ul className="st-units">
      {repo.kana.groups.filter((group) => group.script === script).map((group) => {
        const unit = kanaGroups.find((item) => item.id === group.id)
        if (!unit) return null
        const isOpen = open === group.id
        const [, subtitle = group.title_zh] = group.title_zh.split('：')
        return (
          <li key={group.id} className="st-unit">
            <div className="st-unit-row">
              <Link to={sessionUrl('kana_group', { groupId: group.id })} className="st-unit-main">
                <span className="st-unit-text">
                  <Ja serif className="st-unit-kana">{(group.base_chars.length > 0 ? group.base_chars : group.unlock_variants.slice(0, 6)).join(' ')}</Ja>
                  <span>{subtitle}{group.id === nextGroupId && <em>下一步</em>}</span>
                  <ProgressLine counts={unit} label={group.title_zh} />
                </span>
              </Link>
              <button type="button" className="st-unit-toggle" aria-expanded={isOpen} aria-label={`${subtitle}：只练一种题`} onClick={() => setOpen(isOpen ? null : group.id)}>
                <span>单练</span><ChevronDown size={18} aria-hidden />
              </button>
            </div>
            {isOpen && (
              <div className="st-drills">{KANA_DRILLS.map((drill) => <Link key={drill.kind} to={sessionUrl('kana_group', { groupId: group.id, kind: drill.kind })}>{drill.labelZh}</Link>)}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function SkeletonGroups() {
  const { skeletonGroups } = useDashboardStats()
  return (
    <ul className="st-units">
      {[...repo.pointsByGroup].map(([groupNo, points]) => {
        const unit = skeletonGroups.find((item) => item.id === String(groupNo))
        return unit && (
          <UnitRow key={groupNo} counts={unit} to={sessionUrl('skeleton_group', { groupNo })} glyph={String(groupNo)} title={points[0].group_title_zh}
            note={<Ja>{points.slice(0, 3).map((point) => point.pattern).join('、')}</Ja>} />
        )
      })}
    </ul>
  )
}

function WordsAndPassages() {
  const { vocabTiers, readingLevels } = useDashboardStats()
  return (
    <>
      <h4 className="st-pick-title">词</h4>
      <ul className="st-units">
        {TIERS.map((tier) => (
          <UnitRow key={tier} counts={vocabTiers[tier]} to={sessionUrl('vocab_batch', { tier })} glyph={TIER_LABEL[tier].sample.slice(0, 1)}
            title={`${TIER_LABEL[tier].titleZh} · ${vocabTiers[tier].total} 词`} note={TIER_LABEL[tier].noteZh} />
        ))}
      </ul>
      <h4 className="st-pick-title">真文</h4>
      <ul className="st-units">
        {READING_LEVELS.map(({ level, titleZh, noteZh }) => {
          const unit = readingLevels.find((item) => item.id === String(level))
          return unit && (
            <UnitRow key={level} counts={unit} to={sessionUrl('reading_level', { level })} glyph={`L${level}`} title={`${titleZh} · ${unit.total} 篇`} note={noteZh}
              side={<Link className="st-unit-toggle" to={`/study/reader?level=${level}`}>选篇</Link>} />
          )
        })}
      </ul>
    </>
  )
}
