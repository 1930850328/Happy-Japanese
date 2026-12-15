import { ScanLine, X } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'

import { analyze, enhanceAnalysis, remoteEndpoint } from './analyzer'
import { PASTE_EXAMPLES } from './corpus'
import { useXrayGesture } from './hooks'
import { LensLine } from './LensLine'
import { tokenKeys } from './lens-utils'
import { recordClicks, type KnownView } from './store'
import type { LensAnalysis, LensSentence } from './types'
import s from './lens.module.css'

type SentenceUi = { open: number | null; folded: number[]; xray: 0 | 1 | 2 | 3 }

const IDLE: SentenceUi = { open: null, folded: [], xray: 0 }

function focusFor(sentence: LensSentence, xray: number): Set<number> | null {
  if (xray === 1) {
    const lit = new Set<number>()
    sentence.tokens.forEach((token, index) => {
      if (token.final) lit.add(index)
    })
    return lit.size > 0 ? lit : null
  }
  if (xray === 2 && sentence.objectIndex !== undefined) {
    const lit = new Set<number>([sentence.objectIndex])
    if (sentence.objectIndex > 0) lit.add(sentence.objectIndex - 1)
    return lit
  }
  return null
}

function captionFor(sentence: LensSentence, xray: number): string | null {
  if (xray === 1) return '① 先看句尾，红的是否定'
  if (xray === 2) return sentence.objectIndex !== undefined ? '② 找 を：亮着的是被处理的对象' : '② 这句没有 を'
  if (xray === 3) return sentence.modifiers.length > 0 ? '③ 定语折起，只剩主干' : '③ 没有定语，主干就是全句'
  return null
}

type RowProps = {
  sentence: LensSentence
  view: KnownView
  ui: SentenceUi
  onChange: (next: SentenceUi) => void
}

function SentenceRow({ sentence, view, ui, onChange }: RowProps) {
  const lookTimer = useRef<number | null>(null)
  /** 没开就开；已经在拍子里就手动快进一拍（1→2→3→退出）。 */
  const startXray = () => {
    if (lookTimer.current !== null) window.clearTimeout(lookTimer.current)
    lookTimer.current = null
    if (ui.xray === 1) {
      onChange({ ...ui, open: null, xray: 2 })
      return
    }
    if (ui.xray === 2) {
      onChange({ open: null, folded: sentence.modifiers.map((_, index) => index), xray: 3 })
      return
    }
    if (ui.xray === 3) {
      onChange(IDLE)
      return
    }
    const final = sentence.finalIndex
    const tail = final !== undefined && sentence.tokens[final].kind === 'tail'
    if (tail) recordClicks(tokenKeys(sentence.tokens[final]))
    onChange({ open: tail ? final : null, folded: [], xray: 1 })
  }
  const xrayGesture = useXrayGesture(startXray)

  useEffect(
    () => () => {
      if (lookTimer.current !== null) window.clearTimeout(lookTimer.current)
    },
    [],
  )

  // X 光三拍自动推进。
  useEffect(() => {
    if (ui.xray !== 1 && ui.xray !== 2) return
    const timer = window.setTimeout(
      () => {
        if (ui.xray === 1) onChange({ ...ui, open: null, xray: 2 })
        else onChange({ open: null, folded: sentence.modifiers.map((_, index) => index), xray: 3 })
      },
      ui.xray === 1 ? 1500 : 1200,
    )
    return () => window.clearTimeout(timer)
  }, [onChange, sentence.modifiers, ui])

  const onToken = (index: number) => {
    if (lookTimer.current !== null) window.clearTimeout(lookTimer.current)
    lookTimer.current = null
    if (ui.open === index) {
      onChange({ ...ui, open: null })
      return
    }
    // 停留够久才进欠账池（双击 X 光时一闪而过的不算）；长尾巴里已经认识的片不动。
    const token = sentence.tokens[index]
    const keys = token.kind === 'tail' ? tokenKeys(token).filter((key) => !view.known(key)) : tokenKeys(token)
    lookTimer.current = window.setTimeout(() => {
      lookTimer.current = null
      recordClicks(keys)
    }, 380)
    onChange({ ...ui, open: index, xray: 0 })
  }
  const onFold = (modifier: number) => {
    const folded = ui.folded.includes(modifier) ? ui.folded.filter((value) => value !== modifier) : [...ui.folded, modifier]
    onChange({ ...ui, folded })
  }

  return (
    <li className={s.pasteRow}>
      <div className={s.pasteSentence} {...xrayGesture}>
        <LensLine
          sentence={sentence}
          view={view}
          size="list"
          open={ui.open}
          folded={new Set(ui.folded)}
          focus={focusFor(sentence, ui.xray)}
          onToken={onToken}
          onFold={onFold}
        />
      </div>
      <div className={s.pasteRowFoot}>
        <button type="button" className={s.textBtn} onClick={startXray} data-on={ui.xray > 0}>
          <ScanLine size={14} aria-hidden="true" />
          {ui.xray > 0 ? `X 光 ${ui.xray} / 3` : 'X 光'}
        </button>
        <span className={s.pasteCaption} aria-live="polite">
          {captionFor(sentence, ui.xray)}
        </span>
      </div>
    </li>
  )
}

type PasteLensProps = { view: KnownView; active: boolean }

export function PasteLens({ view, active }: PasteLensProps) {
  const [text, setText] = useState('')
  const [uiByRow, setUiByRow] = useState<{ hash: string; rows: Record<number, SentenceUi> }>({ hash: '', rows: {} })
  const [remote, setRemote] = useState<LensAnalysis | null>(null)
  const deferred = useDeferredValue(text)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  // 本地引擎：同步、0ms、命中 Hash 缓存。
  const local = useMemo(() => analyze(deferred), [deferred])

  // 可插拔 LLM 增强：没配 endpoint 就什么都不发；失败静默留在本地结果。
  useEffect(() => {
    if (!remoteEndpoint() || !local.text.trim()) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void enhanceAnalysis(local.text, controller.signal).then((result) => {
        if (result && !controller.signal.aborted) setRemote(result)
      })
    }, 700)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [local.hash, local.text])

  const analysis = remote && remote.hash === local.hash ? remote : local
  const rows = uiByRow.hash === analysis.hash ? uiByRow.rows : {}
  const setRow = (index: number, next: SentenceUi) =>
    setUiByRow((current) => ({
      hash: analysis.hash,
      rows: { ...(current.hash === analysis.hash ? current.rows : {}), [index]: next },
    }))

  const empty = analysis.sentences.length === 0

  return (
    <main className={s.paste} hidden={!active}>
      <div className={s.pasteInner}>
        <div className={s.pasteBox}>
          <label className={s.srOnly} htmlFor="lens-input">
            粘贴任意日文
          </label>
          <textarea
            id="lens-input"
            ref={inputRef}
            className={s.pasteInput}
            lang="ja"
            rows={3}
            value={text}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder="把推特、游戏对话、轻小说、歌词贴进来。"
            onChange={(event) => setText(event.target.value)}
          />
          {text ? (
            <button
              type="button"
              className={s.pasteClear}
              aria-label="清空"
              onClick={() => {
                setText('')
                inputRef.current?.focus()
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className={s.examples}>
          <span className={s.examplesLabel}>没有现成的？试一条</span>
          {PASTE_EXAMPLES.map((example) => (
            <button key={example.label} type="button" className={s.example} onClick={() => setText(example.text)}>
              {example.label}
            </button>
          ))}
        </div>

        {empty ? (
          <p className={s.pasteEmpty}>贴进来的每一句，都会套上你现在这副眼镜：你已经认识的不再标，只补你缺的那一点。</p>
        ) : (
          <>
            <p className={s.pasteMeta} aria-live="polite">
              <span>
                {analysis.sentences.length} 句 · {analysis.engine === 'llm' ? 'LLM 增强' : '本地引擎，离线即时'}
              </span>
              <span>单击看解释 · 双击或长按 X 光</span>
            </p>
            <ol className={s.pasteList}>
              {analysis.sentences.map((sentence, index) => (
                <SentenceRow
                  key={`${analysis.hash}:${index}`}
                  sentence={sentence}
                  view={view}
                  ui={rows[index] ?? IDLE}
                  onChange={(next) => setRow(index, next)}
                />
              ))}
            </ol>
          </>
        )}
      </div>
    </main>
  )
}
