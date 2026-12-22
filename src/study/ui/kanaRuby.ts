import { contentRepo, type TextSegment } from '../engine/index.ts'
import { kanaUnits } from '../engine/text.ts'

export interface RubyPart {
  text: string
  /** 汉字和标点为空：汉字读音不考，也不标。 */
  romaji: string
}

/** 助词 は／へ 读 wa／e。只看「贴在别的字后面、并且在小块末尾」的情况。 */
const PARTICLE_SOUND: Record<string, string> = { は: 'wa', へ: 'e', を: 'o' }

/** 把一小块文字拆成「假名 + 读音」，供「假名拆解」提示使用。 */
export function rubyParts(segment: TextSegment): RubyPart[] {
  const { text } = segment
  const parts: RubyPart[] = []
  let at = 0
  for (const unit of kanaUnits(text)) {
    if (unit.start > at) parts.push({ text: text.slice(at, unit.start), romaji: '' })
    const end = unit.start + unit.text.length
    const item = contentRepo.kanaByChar.get(unit.text)
    let romaji = item?.romaji ?? ''
    if (item?.category === 'chouon') romaji = '拉长'
    else if (item?.category === 'sokuon') romaji = '停'
    else if (end === text.length && unit.start > 0 && PARTICLE_SOUND[unit.text]) romaji = PARTICLE_SOUND[unit.text]
    parts.push({ text: unit.text, romaji })
    at = end
  }
  if (at < text.length) parts.push({ text: text.slice(at), romaji: '' })
  return parts
}
