import '@fontsource/noto-serif-jp/400.css'
import '@fontsource/noto-serif-jp/700.css'

import { Layers, Moon, Sun } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { Icebreaker } from './raw-lens/Icebreaker'
import { KataDecoder } from './raw-lens/KataDecoder'
import { KnownMapDrawer } from './raw-lens/KnownMapDrawer'
import { PasteLens } from './raw-lens/PasteLens'
import { StreamView } from './raw-lens/StreamView'
import {
  finishIcebreaker,
  makeView,
  nakedRate,
  replayIcebreaker,
  setTheme,
  totalStat,
  useLensState,
  type Preview,
} from './raw-lens/store'
import s from './raw-lens/lens.module.css'

type View = 'stream' | 'lens'

const PAPER = { day: '#faf8f4', night: '#171614' } as const

/**
 * 生肉透镜（Raw Lens）· Phase 1 MVP
 * 一副会自己变淡的眼镜：只做「纯视觉看懂日文生肉」，没有音频、没有打卡、没有弹窗词典。
 */
export function RawLensPage() {
  const state = useLensState()
  const [view, setView] = useState<View>('stream')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [preview, setPreview] = useState<Preview>('mine')
  const [kataOpen, setKataOpen] = useState(false)

  // 沉浸态：把页面底色铺满到 body，离开时还原。
  useEffect(() => {
    const { body } = document
    const previousBackground = body.style.background
    const previousTitle = document.title
    body.style.background = PAPER[state.theme]
    document.title = '生肉透镜 · 看懂日文生肉'
    return () => {
      body.style.background = previousBackground
      document.title = previousTitle
    }
  }, [state.theme])

  const known = useMemo(() => makeView(state.items, preview), [preview, state.items])
  const overall = nakedRate(totalStat(state.stats))

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false)
    setPreview('mine')
  }, [])

  const replay = useCallback(() => {
    closeDrawer()
    replayIcebreaker()
  }, [closeDrawer])

  const openKata = useCallback(() => {
    closeDrawer()
    setKataOpen(true)
  }, [closeDrawer])

  const finishIce = useCallback((learned: boolean, thenKata?: boolean) => {
    finishIcebreaker(learned)
    if (thenKata) setKataOpen(true)
  }, [])

  if (!state.onboarded) {
    return (
      <div className={s.page} data-theme={state.theme}>
        <Icebreaker onDone={finishIce} />
      </div>
    )
  }

  const reading = !kataOpen
  const readCount = totalStat(state.stats).sentences

  return (
    <div className={s.page} data-theme={state.theme}>
      <header className={s.top}>
        <Link to="/" className={s.wordmark} aria-label="生肉透镜，返回首页">
          生肉透镜
        </Link>
        <div className={s.seg} role="tablist" aria-label="视图">
          <button type="button" role="tab" className={s.segBtn} aria-selected={view === 'stream'} onClick={() => setView('stream')}>
            生肉流
          </button>
          <button type="button" role="tab" className={s.segBtn} aria-selected={view === 'lens'} onClick={() => setView('lens')}>
            透镜
          </button>
        </div>
        <div className={s.topRight}>
          <button
            type="button"
            className={s.rate}
            onClick={() => setDrawerOpen(true)}
            aria-label={`已知图谱，裸读率 ${overall === null ? '暂无' : `${overall}%`}`}
          >
            <Layers size={15} aria-hidden="true" />
            裸读 <b>{overall === null ? '—' : `${overall}%`}</b>
          </button>
          <button
            type="button"
            className={s.iconBtn}
            aria-label={state.theme === 'day' ? '切到夜间护眼' : '切到日间纸色'}
            onClick={() => setTheme(state.theme === 'day' ? 'night' : 'day')}
          >
            {state.theme === 'day' ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
          </button>
        </div>
      </header>

      {preview !== 'mine' ? (
        <p className={s.previewBar} role="status">
          预览中：{preview === 'novice' ? '新手态' : '30 天老手态'} · 关掉面板即恢复
        </p>
      ) : null}

      {/* 两个视图都常驻，切换时不丢进度和贴进来的文本。 */}
      <StreamView
        view={known}
        active={reading && view === 'stream'}
        readCount={readCount}
        kataDone={state.kataDone}
        onOpenKata={openKata}
        onOpenLens={() => setView('lens')}
      />
      <PasteLens view={known} active={reading && view === 'lens'} />

      <KnownMapDrawer
        open={drawerOpen}
        state={state}
        preview={preview}
        onPreview={setPreview}
        onClose={closeDrawer}
        onReplay={replay}
        onOpenKata={openKata}
      />

      {/* 片假名 30 词破译：全屏纯净层，不占顶栏的位置。 */}
      {kataOpen ? <KataDecoder onClose={() => setKataOpen(false)} /> : null}
    </div>
  )
}
