import type { TextSegment } from './types.ts'

const KANA = /[ぁ-ゖァ-ヺー]/
const SMALL = /[ゃゅょぁぃぅぇぉャュョァィゥェォ]/

export interface KanaUnit {
  text: string
  start: number
}

/** 把文本里的假名拆成教学单位：きゃ、ファ 算一个；汉字等其他字符跳过。 */
export function kanaUnits(text: string): KanaUnit[] {
  const units: KanaUnit[] = []
  for (let i = 0; i < text.length; i += 1) {
    if (!KANA.test(text[i])) continue
    const size = i + 1 < text.length && SMALL.test(text[i + 1]) ? 2 : 1
    units.push({ text: text.slice(i, i + size), start: i })
    i += size - 1
  }
  return units
}

/** 统一罗马字的几种常见拼法，让 si/shi、tu/tsu、ra-men/raamen 都算对。 */
export function normalizeRomaji(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s'’]/g, '')
    .replace(/([aeiou])[-ー]/g, '$1$1')
    .replace(/tch/g, 'cch')
    .replace(/(?:sy|shy)(?=[auo])/g, 'sh')
    .replace(/(?:ty|cy|chy)(?=[auo])/g, 'ch')
    .replace(/(?:zy|jy)(?=[auo])/g, 'j')
    .replace(/si/g, 'shi')
    .replace(/ti/g, 'chi')
    .replace(/tu/g, 'tsu')
    .replace(/zi/g, 'ji')
    .replace(/(?<![sc])hu/g, 'fu')
}

/** 单个假名：只认内容表列出的拼法，忽略大小写和空白。 */
export function isKanaRomajiAccepted(input: string, accepted: readonly string[]): boolean {
  return accepted.includes(input.normalize('NFKC').trim().toLowerCase())
}

/** 整词拼读。 */
export function isWordRomajiAccepted(input: string, romaji: string): boolean {
  return normalizeRomaji(input) === normalizeRomaji(romaji)
}

// ---------------------------------------------------------------- 切成可点击的小块

const TOKEN = /[\p{Script=Han}々〆0-9０-９]+|[ァ-ヺー]+|[ぁ-ゖ]+|[A-Za-z]+|[^\p{Script=Han}々〆0-9０-９ァ-ヺーぁ-ゖA-Za-z]+/gu
const PARTICLES = ['から', 'まで', 'より', 'だけ', 'しか', 'など', 'では', 'には', 'とは', 'でも', 'にも', 'を', 'は', 'が', 'に', 'で', 'と', 'も', 'の', 'へ', 'や']
/** 这些汉字后面的 が／に／も 是动词词尾，不是助词（泳がない、死にそう）。 */
const NOT_PARTICLE = /^(?:[泳急騒脱防稼]が|死[にの])/

type Lexicon = ReadonlySet<string>

function longestWord(text: string, lexicon: Lexicon): string | undefined {
  for (let size = Math.min(8, text.length); size >= 2; size -= 1)
    if (lexicon.has(text.slice(0, size))) return text.slice(0, size)
  return undefined
}

/** 返回一段平假名内部的切点（不含首尾）。 */
function hiraganaCuts(run: string, stem: string, lexicon: Lexicon): number[] {
  const cuts: number[] = []
  let at = 0
  let head = stem
  while (at < run.length) {
    const rest = run.slice(at)
    const wordSize = head ? 0 : (longestWord(rest, lexicon)?.length ?? 0)
    const after = rest.slice(wordSize)
    const particle =
      (head || wordSize > 0) && !NOT_PARTICLE.test(head.slice(-1) + after)
        ? PARTICLES.find((item) => after.startsWith(item) && longestWord(after.slice(item.length), lexicon))
        : undefined
    let size = 0
    if (particle) size = wordSize + particle.length
    else if (wordSize > 0 && (longestWord(after, lexicon)?.length ?? 0) >= 3) size = wordSize
    else {
      const object = rest.indexOf('を')
      size = object >= 0 ? object + 1 : rest.length
    }
    at += size
    head = ''
    if (at < run.length) cuts.push(at)
  }
  return cuts
}

const HAN = '[\\p{Script=Han}々]'
/** 读者眼里是一个词、但汉字中间夹着假名的写法：飲み物、食べ終わる、間に合う。 */
const COMPOUND = new RegExp(`${HAN}[きしちみりびぎえけせべめれ](?=[物方手者口出込終始合切直続過付会])|間に(?=合)|[買洗]い(?=物)`, 'gu')
/** 时间词、副词直接连着汉字时要断开：今日|来た。 */
const LEADING_ADVERB = new RegExp(`(?:今日|明日|昨日|毎朝|毎日|先週|来週|来月|全部|絶対)(?=(?!中)${HAN})`, 'gu')

/** 修正只看字形切不对的几处，直接改 cuts。 */
function refineCuts(text: string, cuts: Set<number>, lexicon: Lexicon) {
  // お茶、ご飯：敬语的 お／ご 跟后面的汉字走。
  for (const match of text.matchAll(/[おご](?=[\p{Script=Han}])/gu)) {
    const at = match.index
    const endsWord = [2, 3, 4].some((size) => at + 1 >= size && lexicon.has(text.slice(at + 1 - size, at + 1)))
    if (endsWord) continue
    cuts.delete(at + 1)
    // 朝ご飯 是一个词；前面是汉字时不断开。
    if (!/\p{Script=Han}/u.test(text[at - 1] ?? '')) cuts.add(at)
  }
  for (const match of text.matchAll(COMPOUND)) cuts.delete(match.index + match[0].length)
  for (const match of text.matchAll(LEADING_ADVERB)) cuts.add(match.index + match[0].length)
}

/** 不依赖运行环境的分词器，所有小块首尾相接必然等于原文。返回升序切点（含 0 和末尾）。 */
function naturalCuts(text: string, lexicon: Lexicon): Set<number> {
  const cuts = new Set<number>([0, text.length])
  let stem = ''
  for (const match of text.matchAll(TOKEN)) {
    const token = match[0]
    const start = match.index
    if (/^[ぁ-ゖ]/.test(token)) {
      if (!stem) cuts.add(start)
      for (const cut of hiraganaCuts(token, stem, lexicon)) cuts.add(start + cut)
      stem = ''
    } else {
      cuts.add(start)
      stem = /^[\p{Script=Han}々〆0-9０-９ァ-ヺーA-Za-z]/u.test(token) ? token : ''
    }
  }
  refineCuts(text, cuts, lexicon)
  return cuts
}

const isClickable = (text: string) => /[\p{L}\p{N}]/u.test(text)

function toSegments(text: string, cuts: Set<number>): TextSegment[] {
  const sorted = [...cuts].sort((a, b) => a - b)
  return sorted.slice(1).map((end, index) => {
    const part = text.slice(sorted[index], end)
    return { index, text: part, start: sorted[index], end, clickable: isClickable(part), lineBreak: part === '／' }
  })
}

export interface EvidenceSegments {
  segments: TextSegment[]
  targetSegmentIndexes: number[]
}

/** 证据太短时不再切碎，免得一个答案要点好几下。 */
const KEEP_WHOLE_LENGTH = 6
/** なければならない 这样的整串词尾是一个意思，再长也算一块。 */
const ONE_ENDING = /^[ぁ-ゖ]+$/

export function createSegmenter(lexicon: Lexicon) {
  const cutsOf = (text: string) => {
    const cuts = naturalCuts(text, lexicon)
    // 换行符单独成块，UI 才能直接换行。
    for (let i = text.indexOf('／'); i >= 0; i = text.indexOf('／', i + 1)) cuts.add(i).add(i + 1)
    return cuts
  }
  return {
    split: (text: string, extraCuts: readonly number[] = []): TextSegment[] => {
      const cuts = cutsOf(text)
      for (const cut of extraCuts) cuts.add(cut)
      return toSegments(text, cuts)
    },
    /** span 必须在 text 中恰好出现一次，否则返回 null。 */
    splitEvidence: (text: string, span: string): EvidenceSegments | null => {
      const start = text.indexOf(span)
      if (!span || start < 0 || text.indexOf(span, start + 1) >= 0) return null
      const end = start + span.length
      const cuts = cutsOf(text)
      if (span.length <= KEEP_WHOLE_LENGTH || ONE_ENDING.test(span)) for (const cut of [...cuts]) if (cut > start && cut < end) cuts.delete(cut)
      // 证据落在长片段中间时，在它的两头强制切开：飲ま｜ない。
      cuts.add(start).add(end)
      const segments = toSegments(text, cuts)
      return {
        segments,
        targetSegmentIndexes: segments.filter((item) => item.start >= start && item.end <= end).map((item) => item.index),
      }
    },
  }
}

export type Segmenter = ReturnType<typeof createSegmenter>

/** 在例句里找到目标词；词尾变了形（くれる→くれた）就高亮不变的部分加后面的假名词尾。 */
export function findWordInExample(example: string, surface: string): { start: number; end: number } | null {
  const exact = example.indexOf(surface)
  if (exact >= 0) return { start: exact, end: exact + surface.length }
  const stemSource = surface.endsWith('する') ? surface.slice(0, -2) : surface.slice(0, -1)
  for (let size = stemSource.length; size >= 1; size -= 1) {
    const start = example.indexOf(stemSource.slice(0, size))
    if (start < 0) continue
    let end = start + size
    while (end < example.length && /[ぁ-ゖ]/.test(example[end])) end += 1
    return { start, end }
  }
  return null
}
