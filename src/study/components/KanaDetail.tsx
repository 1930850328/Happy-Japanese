import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useCallback, useState, type ReactNode } from 'react'

import type { KanaItem } from '../../generated/content/types.ts'
import { levelOf, romajiLabel } from '../engine/index.ts'
import { useStudyStore } from '../hooks/useStudyStore.ts'
import { dragToClose } from '../ui/dragToClose.ts'
import { Ja, LevelTag, SpeakButton } from './common.tsx'

export const ItemLevel = ({ id }: { id: string }) => <LevelTag level={useStudyStore((state) => levelOf(state.progress, id))} />

export function KanaDetail({ item, lit = false, children }: { item: KanaItem; lit?: boolean; children?: ReactNode }) {
  return (
    <div className="st-kana-detail">
      <div className="st-kana-detail-head"><Ja serif className={`st-glyph ${lit ? 'is-lit' : ''}`}>{item.char}</Ja><div><b>{romajiLabel(item)}</b><SpeakButton text={item.char} /></div></div>
      <p className="st-kana-tags">
        <span>{item.tier === 'core' ? '常用' : '少见'}</span>
        {item.tier === 'core' && <ItemLevel id={item.id} />}
        {item.pair_char && <span>{item.script === 'hiragana' ? '片假名' : '平假名'} <Ja serif>{item.pair_char}</Ja></span>}
        {item.origin_kanji && <span>来自 <Ja serif>{item.origin_kanji}</Ja></span>}
      </p>
      <p className="st-mnemonic">{item.mnemonic_zh}</p>
      {item.note && <p className="st-fine">{item.note}</p>}
      {children}
    </div>
  )
}

/** 底部弹层：点空白、点叉、按 Esc，或者往下拖着关。 */
export function DetailDialog({ title, trigger, children }: { title: string; trigger: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const attach = useCallback((sheet: HTMLDivElement | null) => (sheet ? dragToClose(sheet, () => setOpen(false)) : undefined), [])
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="st-overlay" />
        <Dialog.Content ref={attach} className="st-root st-sheet" aria-describedby={undefined}>
          <span className="st-sheet-grip" aria-hidden />
          <Dialog.Title className="st-sr">{title}</Dialog.Title>
          {children}
          <Dialog.Close className="st-icon-btn st-sheet-close" aria-label="关闭"><X size={20} aria-hidden /></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
