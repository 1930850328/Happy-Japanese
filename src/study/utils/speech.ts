/** 可选的日语朗读。没有 Web Speech、没有日语语音包时一律安静返回 false，不抛错。 */

const synth = (): SpeechSynthesis | null => {
  try {
    return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null
  } catch {
    return null
  }
}

const isJapanese = (voice: SpeechSynthesisVoice) => voice.lang.replace('_', '-').toLowerCase().startsWith('ja')

/** 语音列表是异步加载的：首次可能为空，等一小会儿再看。 */
function loadVoices(engine: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const ready = engine.getVoices()
  if (ready.length > 0 || typeof engine.addEventListener !== 'function') return Promise.resolve(ready)
  return new Promise((resolve) => {
    const finish = () => {
      window.clearTimeout(timer)
      engine.removeEventListener('voiceschanged', finish)
      resolve(engine.getVoices())
    }
    const timer = window.setTimeout(finish, 800)
    engine.addEventListener('voiceschanged', finish)
  })
}

/** 返回是否真的开始朗读。只在用户点击时调用，从不自动播放。 */
export async function speakJa(text: string): Promise<boolean> {
  const engine = synth()
  const content = text.replaceAll('／', '。').trim()
  if (!engine || !content) return false
  try {
    const voices = await loadVoices(engine)
    const voice = voices.find(isJapanese)
    // 有语音列表却没有日语：硬读会变成别的语言的怪腔，不如安静。
    if (!voice && voices.length > 0) return false
    const utterance = new SpeechSynthesisUtterance(content)
    utterance.lang = 'ja-JP'
    utterance.rate = 0.9
    if (voice) utterance.voice = voice
    engine.cancel()
    engine.speak(utterance)
    return voices.length > 0
  } catch {
    return false
  }
}

export function stopSpeaking(): void {
  try {
    synth()?.cancel()
  } catch {
    // 停不下来也无妨。
  }
}
