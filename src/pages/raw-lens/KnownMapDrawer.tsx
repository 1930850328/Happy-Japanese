import { ArrowRight, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { CHANNEL_LABEL, CORPUS_BY_ID, type ChannelId } from './corpus'
import { LensLine } from './LensLine'
import { keyLabel } from './lens-utils'
import { CONTRACTIONS, FALSE_FRIENDS, GLUE, KATA_WORDS } from './lexicon'
import type { KataTag } from './types'
import {
  levelOf,
  makeView,
  nakedRate,
  resetKnownMap,
  toggleItem,
  totalStat,
  MASTER_LEVEL,
  type LensState,
  type Preview,
} from './store'
import s from './lens.module.css'

type Tab = 'glue' | 'contraction' | 'friend' | 'kata'

type Cell = { key: string; label: string; gloss: string }

/** 一个 Tab 里可以分小节（片假名按四类标签分）。 */
type Section = { title?: string; cells: Cell[] }

const KATA_TAGS: KataTag[] = ['外来语', '缩写', '强调词', '拟声词']

const SECTIONS: Record<Tab, Section[]> = {
  glue: [{ cells: GLUE.map((entry) => ({ key: entry.key, label: entry.forms[0], gloss: entry.gloss })) }],
  contraction: [{ cells: CONTRACTIONS.map((entry) => ({ key: entry.key, label: entry.label, gloss: `← ${entry.standard}` })) }],
  friend: [{ cells: FALSE_FRIENDS.map((entry) => ({ key: entry.key, label: entry.forms[0], gloss: entry.is })) }],
  kata: KATA_TAGS.map((tag) => ({
    title: tag,
    cells: KATA_WORDS.filter((entry) => entry.tag === tag).map((entry) => ({
      key: `k:${entry.word}`,
      label: entry.word,
      gloss: entry.wasei ? `${entry.gloss} ⚠和制` : entry.gloss,
    })),
  })),
}

const CELLS: Record<Tab, Cell[]> = {
  glue: SECTIONS.glue.flatMap((section) => section.cells),
  contraction: SECTIONS.contraction.flatMap((section) => section.cells),
  friend: SECTIONS.friend.flatMap((section) => section.cells),
  kata: SECTIONS.kata.flatMap((section) => section.cells),
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'glue', label: '胶水' },
  { id: 'contraction', label: '缩约' },
  { id: 'friend', label: '假朋友' },
  { id: 'kata', label: '片假名' },
]

const PREVIEWS: { id: Preview; label: string }[] = [
  { id: 'novice', label: '新手态' },
  { id: 'mine', label: '我现在' },
  { id: 'veteran', label: '30 天老手态' },
]

const PREVIEW_NOTE: Record<Preview, string> = {
  novice: '第一天：每个胶水、每个假名词都还带着线。',
  mine: '你现在的眼镜：已经认识的不再标。',
  veteran: '30 天后：只剩句尾、否定和定语三样骨架。',
}

/** 预览用的样句：胶水、片假名、假朋友、长尾巴、定语都有。 */
const SAMPLE_IDS = ['t04', 'n01']

type KnownMapDrawerProps = {
  open: boolean
  state: LensState
  preview: Preview
  onPreview: (preview: Preview) => void
  onClose: () => void
  onReplay: () => void
  onOpenKata: () => void
}

export function KnownMapDrawer({ open, state, preview, onPreview, onClose, onReplay, onOpenKata }: KnownMapDrawerProps) {
  const [tab, setTab] = useState<Tab>('glue')
  const [confirmReset, setConfirmReset] = useState(false)
  const panelRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    panelRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, open])

  if (!open) return null

  const view = makeView(state.items, preview)
  const total = totalStat(state.stats)
  const overall = nakedRate(total)
  const debts = Object.entries(state.items)
    .filter(([, item]) => item.debt)
    .map(([key]) => keyLabel(key))
  const knownCount = (list: Cell[]) => list.filter((cell) => levelOf(state.items, cell.key) >= MASTER_LEVEL).length

  return (
    <div className={s.drawerRoot}>
      <button type="button" className={s.scrim} aria-label="关闭已知图谱" onClick={onClose} />
      <aside className={s.drawer} role="dialog" aria-modal="true" aria-label="已知图谱" tabIndex={-1} ref={panelRef}>
        <header className={s.drawerHead}>
          <h2 className={s.drawerTitle}>已知图谱</h2>
          <button type="button" className={s.iconBtn} aria-label="关闭" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className={s.drawerBody}>
          <button type="button" className={s.kataEntry} onClick={onOpenKata}>
            <span className={s.kataEntryMain}>
              <b>片假名 30 词无声破译</b>
              <span>
                {state.kataDone ? '已破译过，可以再看一遍' : '30 个早就认识的词，顺手认全 46 个字'}
              </span>
            </span>
            <ArrowRight size={18} aria-hidden="true" />
          </button>

          <section className={s.block} aria-label="裸读率">
            <div className={s.rateHead}>
              <span className={s.blockLabel}>裸读率</span>
              <b className={s.rateBig}>{overall === null ? '—' : `${overall}%`}</b>
            </div>
            <ul className={s.rateList}>
              {(Object.keys(CHANNEL_LABEL) as ChannelId[]).map((channel) => {
                const stat = state.stats[channel]
                const rate = nakedRate(stat)
                return (
                  <li key={channel}>
                    <span>{CHANNEL_LABEL[channel]}</span>
                    <b>{rate === null ? '—' : `${rate}%`}</b>
                    <i>{stat.sentences} 句</i>
                  </li>
                )
              })}
            </ul>
            <p className={s.blockNote}>没点开就读过去的块 ÷ 读过的全部块。</p>
            {debts.length > 0 ? (
              <p className={s.blockNote}>
                欠账池 {debts.length}：{debts.slice(0, 8).join('、')}
                {debts.length > 8 ? '…' : ''}（会在后面几句回流）
              </p>
            ) : null}
          </section>

          <section className={s.block} aria-label="迷雾退潮预览">
            <span className={s.blockLabel}>迷雾退潮预览</span>
            <div className={s.previewSeg} role="radiogroup" aria-label="预览状态">
              {PREVIEWS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={preview === option.id}
                  className={s.previewBtn}
                  onClick={() => onPreview(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <div className={s.sample}>
              {SAMPLE_IDS.map((id) => {
                const item = CORPUS_BY_ID.get(id)
                return item ? <LensLine key={id} sentence={item.sentence} view={view} size="mini" /> : null
              })}
            </div>
            <p className={s.blockNote}>{PREVIEW_NOTE[preview]}</p>
          </section>

          <section className={s.block} aria-label="掌握开关">
            <div className={s.tabs} role="tablist">
              {TABS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === option.id}
                  className={s.tab}
                  onClick={() => setTab(option.id)}
                >
                  {option.label}
                  <i>
                    {knownCount(CELLS[option.id])}/{CELLS[option.id].length}
                  </i>
                </button>
              ))}
            </div>
            <p className={s.blockNote}>点一下切换「已掌握」。已掌握的在原文里不再有任何标记。</p>
            {SECTIONS[tab].map((section) => (
              <div key={section.title ?? tab}>
                {section.title ? (
                  <h3 className={s.cellsTitle}>
                    {section.title}
                    <i>
                      {knownCount(section.cells)}/{section.cells.length}
                    </i>
                  </h3>
                ) : null}
                <ul className={s.cells} data-tab={tab}>
                  {section.cells.map((cell) => {
                    const level = levelOf(state.items, cell.key)
                    const known = level >= MASTER_LEVEL
                    return (
                      <li key={cell.key}>
                        <button
                          type="button"
                          className={s.cell}
                          aria-pressed={known}
                          data-level={level}
                          onClick={() => toggleItem(cell.key)}
                        >
                          <span className={s.cellLabel} lang="ja">
                            {cell.label}
                          </span>
                          <span className={s.cellGloss}>{cell.gloss}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </section>

          <footer className={s.drawerFoot}>
            <button type="button" className={s.textBtn} onClick={onReplay}>
              重看 15 分钟破冰
            </button>
            <button
              type="button"
              className={s.textBtn}
              data-danger={confirmReset}
              onClick={() => {
                if (!confirmReset) {
                  setConfirmReset(true)
                  return
                }
                resetKnownMap()
                setConfirmReset(false)
              }}
              onBlur={() => setConfirmReset(false)}
            >
              {confirmReset ? '再点一次，清空图谱和裸读率' : '清空图谱'}
            </button>
          </footer>
        </div>
      </aside>
    </div>
  )
}
