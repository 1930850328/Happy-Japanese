import type { KanaItem, KanaScript } from '../../generated/content/types.ts'
import { contentRepo as repo, isKanaLit, lessonsOfStation, STATIONS, type UserProgressState } from '../engine/index.ts'

/** 五十音图的传统排法：横着是 a i u e o。空位用全角空格占住。 */
const BASE_ROWS = ['あいうえお', 'かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの', 'はひふへほ', 'まみむめも', 'や　ゆ　よ', 'らりるれろ', 'わ　　　を', 'ん　　　　']
const VOICED_ROWS = ['がぎぐげご', 'ざじずぜぞ', 'だぢづでど', 'ばびぶべぼ', 'ぱぴぷぺぽ']
const GLIDE_HEADS = 'きしちにひみりぎじびぴ'

export type ChartCell = KanaItem | null

const toScript = (text: string, script: KanaScript) =>
  script === 'hiragana' ? text : text.replace(/[ぁ-ゖ]/g, (char) => String.fromCharCode(char.charCodeAt(0) + 0x60))
const cellOf = (char: string): ChartCell => repo.kanaByChar.get(char) ?? null
const rowsOf = (rows: readonly string[], script: KanaScript) => rows.map((row) => [...toScript(row, script)].map(cellOf))

export interface ChartSection {
  title: string
  columns: 5 | 3
  rows: ChartCell[][]
}

function build(script: KanaScript): { base: ChartCell[][]; more: ChartSection[] } {
  const base = rowsOf(BASE_ROWS, script)
  const voiced = rowsOf(VOICED_ROWS, script)
  const glides = [...GLIDE_HEADS].map((head) => [...'ゃゅょ'].map((tail) => cellOf(toScript(head + tail, script))))
  const placed = new Set([...base, ...voiced, ...glides].flat().map((item) => item?.id))
  // 剩下的是 っ、ー 和外来语专用的组合，按教学顺序排。
  const rest = repo.moduleIds.kana.flatMap((id) => repo.kanaById.get(id) ?? []).filter((item) => item.script === script && !placed.has(item.id))
  const restRows = Array.from({ length: Math.ceil(rest.length / 5) }, (_, index) => rest.slice(index * 5, index * 5 + 5))
  return {
    base,
    more: [
      { title: '加两点、加小圈', columns: 5, rows: voiced },
      { title: '两个字拼一个音', columns: 3, rows: glides },
      { title: script === 'hiragana' ? '停一拍' : '拉长、停一拍和外来语专用', columns: 5, rows: restRows },
    ],
  }
}

export const KANA_CHART: Record<KanaScript, { base: ChartCell[][]; more: ChartSection[] }> = { hiragana: build('hiragana'), katakana: build('katakana') }

const baseItems = (script: KanaScript) => KANA_CHART[script].base.flat().filter((item): item is KanaItem => item !== null)
export const BASE_KANA_IDS: ReadonlySet<string> = new Set([...baseItems('hiragana'), ...baseItems('katakana')].map((item) => item.id))

/** 46 个基础字里亮着的，按表里的顺序。 */
export const litIds = (progress: UserProgressState, script: KanaScript) => baseItems(script).filter((item) => isKanaLit(progress, item.id)).map((item) => item.id)
export const litCount = (progress: UserProgressState, script: KanaScript) => litIds(progress, script).length

/** 没亮的字，在路线的哪一站哪一课会学到；从不排课的少见字为 null。 */
export function lessonPlaceOf(item: KanaItem): string | null {
  for (const station of STATIONS) {
    const at = lessonsOfStation(station).findIndex((lesson) => lesson.itemIds.includes(item.id))
    if (at >= 0) return `${station.titleZh}第 ${at + 1} 课`
  }
  return null
}
