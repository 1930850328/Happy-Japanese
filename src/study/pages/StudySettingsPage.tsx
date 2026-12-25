import { ArrowLeft, ArrowRight, ChevronsRight, Download, Upload, Vibrate, Volume2 } from 'lucide-react'
import { useRef, useState } from 'react'

import { Link } from '../components/Link.tsx'
import { StudyShell } from '../components/StudyShell.tsx'
import { importProgressJson, PRESETS, type UserProgressState } from '../engine/index.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { useStudyStore } from '../hooks/useStudyStore.ts'
import { downloadProgress } from '../ui/archive.ts'
import { canVibrate, feel, useFeelPrefs } from '../ui/feel.ts'
import { sessionUrl } from '../ui/sessionParams.ts'

export function StudySettingsPage() {
  usePageTitle('设置')
  return (
    <StudyShell>
      <main className="st-page st-home">
        <header className="st-sub-head">
          <Link to="/study" className="st-icon-btn" aria-label="回首页"><ArrowLeft size={22} aria-hidden /></Link>
          <h1>设置</h1>
        </header>
        <Touch />
        <Archive />
        <Presets />
      </main>
    </StudyShell>
  )
}

/** 震动和音效：开关打开的那一下，就按新设置给一次反馈。 */
function Touch() {
  const { vibrate, sound, autoNext, toggle } = useFeelPrefs()
  const rows = [
    { key: 'vibrate', on: vibrate, icon: Vibrate, label: '震动', show: canVibrate() },
    { key: 'sound', on: sound, icon: Volume2, label: '音效', show: true },
    { key: 'autoNext', on: autoNext, icon: ChevronsRight, label: '答对自动下一题', show: true },
  ] as const
  return (
    <section className="st-setting">
      <h2>手感</h2>
      <div className="st-switches">
        {rows.filter((row) => row.show).map(({ key, on, icon: Icon, label }) => (
          <button key={key} type="button" role="switch" aria-checked={on} onClick={() => { toggle(key); if (key !== 'autoNext') feel('right') }}><Icon size={20} aria-hidden /><b>{label}</b><i aria-hidden /></button>
        ))}
      </div>
      <p className="st-fine">答错了，或者点了喇叭，会停下来等你。</p>
    </section>
  )
}

const knownCount = (progress: UserProgressState) => Object.values(progress.items).filter((item) => item.level !== 'unseen').length

function Archive() {
  const progress = useStudyStore((state) => state.progress)
  const replaceProgress = useStudyStore((state) => state.replaceProgress)
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ progress: UserProgressState; droppedItems: number } | null>(null)
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null)

  const read = async (file: File | undefined) => {
    if (!file) return
    setPending(null)
    setMessage(null)
    try {
      const result = importProgressJson(await file.text())
      if (result.ok) setPending(result)
      else setMessage({ text: result.errorZh, isError: true })
    } catch {
      setMessage({ text: '这个文件打不开，没有导入。', isError: true })
    }
  }
  return (
    <section className="st-setting">
      <h2>存档</h2>
      <p className="st-fine">进度只存在这台设备的浏览器里。换设备、清缓存之前，先导出一份。</p>
      <div className="st-btn-row">
        <button type="button" className="st-btn is-plain" onClick={() => { downloadProgress(progress); setMessage({ text: '已导出，请到下载里查看。', isError: false }) }}><Download size={18} aria-hidden /> 导出存档</button>
        <button type="button" className="st-btn is-plain" onClick={() => input.current?.click()}><Upload size={18} aria-hidden /> 导入存档</button>
      </div>
      <input ref={input} type="file" accept="application/json,.json" hidden aria-label="选择存档文件"
        onChange={(event) => { void read(event.target.files?.[0]); event.target.value = '' }} />
      {pending && (
        <div className="st-import" role="alertdialog" aria-label="确认导入">
          <p><b>备份里：学过 {pending.progress.completedSessions} 课，认得 {knownCount(pending.progress)} 项</b></p>
          <p>现在：学过 {progress.completedSessions} 课，认得 {knownCount(progress)} 项。导入会整个替换，不会合并。</p>
          {pending.droppedItems > 0 && <p>有 {pending.droppedItems} 条记录认不出来，会跳过。</p>}
          <div className="st-btn-row">
            <button type="button" className="st-btn is-plain" onClick={() => setPending(null)}>取消</button>
            <button type="button" className="st-btn is-plain is-strong" onClick={() => { replaceProgress({ ...pending.progress, updatedAt: Date.now() }); setPending(null); setMessage({ text: '导入好了，接着学吧。', isError: false }) }}>替换成备份</button>
          </div>
        </div>
      )}
      {message && <p className={`st-setting-message ${message.isError ? 'is-error' : ''}`} role="status">{message.text}</p>}
    </section>
  )
}

function Presets() {
  const active = useStudyStore((state) => state.progress.activePresetId)
  const setPreset = useStudyStore((state) => state.setPreset)
  return (
    <section className="st-setting">
      <h2>出题方式</h2>
      <p className="st-fine">学的内容和进度都不变，只换题型和顺序，下一课生效。</p>
      <div className="st-presets" role="group" aria-label="出题方式">
        {PRESETS.map((preset) => (
          <button key={preset.id} type="button" aria-pressed={preset.id === active} onClick={() => setPreset(preset.id)}><b>{preset.nameZh}</b><span>{preset.descriptionZh}</span></button>
        ))}
      </div>
      <Link className="st-pick-toggle" to={sessionUrl('mixed_showcase')}><span>想先看看都有什么题？3 分钟体验</span><ArrowRight size={18} aria-hidden /></Link>
    </section>
  )
}
