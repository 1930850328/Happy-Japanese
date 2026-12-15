import { ALL_ITEMS, ITEM_BY_ID, LESSONS, PLAYABLE_LESSONS, SYLLABUS, TOTAL_POINTS, lessonContent } from '../../data/read-course'
import type { Card, Check, Line, SyllabusItem } from '../../data/read-course'
import type { ReadProgress } from './store'

/** 温故 / 热身里的一句：正文 + 可选的轻判断。 */
export type FlowUnit = {
  key: string
  line: Line
  who?: string
  check?: Check
  /** 这句是针对个人薄弱项换进来的。 */
  patched: boolean
}

const FREQ_TOTAL = ALL_ITEMS.reduce((sum, item) => sum + item.freq, 0)

/** 中文读者没学日语之前，靠汉字就能认出的部分（估算）。 */
export const COVERAGE_BASE = 30
/** 学完 60 课骨架后的估算覆盖率；剩下的是靠点词解决的中低频生词。 */
export const COVERAGE_TARGET = 92

function isMastered(item: SyllabusItem, progress: ReadProgress): boolean {
  if (!progress.done[item.lesson]) return false
  return (progress.items[item.id]?.debt ?? 0) === 0
}

export function masteredItems(progress: ReadProgress): SyllabusItem[] {
  return ALL_ITEMS.filter((item) => isMastered(item, progress))
}

/** 已掌握核心项（按负荷计，满分 360）。 */
export function masteredPoints(progress: ReadProgress): number {
  return Math.floor(masteredItems(progress).reduce((sum, item) => sum + item.pts, 0))
}

export function coverageOf(items: SyllabusItem[]): number {
  const freq = items.reduce((sum, item) => sum + item.freq, 0)
  return Math.round(COVERAGE_BASE + ((COVERAGE_TARGET - COVERAGE_BASE) * freq) / FREQ_TOTAL)
}

export function coverage(progress: ReadProgress): number {
  return coverageOf(masteredItems(progress))
}

/** 学完第 n 课（并全部掌握）时的覆盖率，用来在小结里展示“涨了多少”。 */
export function coverageThrough(n: number): number {
  return coverageOf(ALL_ITEMS.filter((item) => item.lesson <= n))
}

export { TOTAL_POINTS }

export function nextLesson(progress: ReadProgress): number | null {
  for (let n = 1; n <= PLAYABLE_LESSONS; n += 1) if (!progress.done[n]) return n
  return null
}

export function lastDoneLesson(progress: ReadProgress): number | null {
  const done = Object.keys(progress.done).map(Number)
  return done.length ? Math.max(...done) : null
}

/** 距离上次学习隔了几天（没学过返回 null）。 */
export function daysAway(progress: ReadProgress, now: number): number | null {
  if (!progress.lastStudyAt) return null
  return Math.floor((now - progress.lastStudyAt) / 86_400_000)
}

export function lessonsDoneToday(progress: ReadProgress, now: number): number {
  const today = new Date(now).toDateString()
  return Object.values(progress.done).filter((entry) => new Date(entry.at).toDateString() === today).length
}

/** 最需要补的条目：只取第 limit 课之前教过的，按欠得多的排前面。 */
export function weakItemIds(progress: ReadProgress, beforeLesson: number, limit: number): string[] {
  return Object.entries(progress.items)
    .filter(([id, stat]) => stat.debt > 0 && ITEM_BY_ID[id] && ITEM_BY_ID[id].lesson < beforeLesson && ITEM_BY_ID[id].lesson <= PLAYABLE_LESSONS)
    .sort((a, b) => b[1].debt - a[1].debt || ITEM_BY_ID[a[0]].lesson - ITEM_BY_ID[b[0]].lesson)
    .slice(0, limit)
    .map(([id]) => id)
}

export function cardOf(itemId: string): Card | undefined {
  const item = ITEM_BY_ID[itemId]
  if (!item) return undefined
  return lessonContent(item.lesson)?.cards.find((card) => card.item === itemId)
}

/** 为一个薄弱条目准备一句补漏句：用它当初那张卡片里的句子和小判断。 */
function patchUnit(itemId: string, progress: ReadProgress): FlowUnit | undefined {
  const card = cardOf(itemId)
  if (!card) return undefined
  const turn = (progress.items[itemId]?.wrong ?? 0) + (progress.items[itemId]?.taps ?? 0)
  const check = card.checks[turn % card.checks.length]
  const line: Line = check.kind === 'meaning' && check.ja ? { ja: check.ja, zh: '' } : card.guess
  return { key: `patch:${itemId}`, line, check, patched: true }
}

export const MAX_PATCHES = 5
/** 一次温故里最多嵌 3 个轻判断，其中补漏句最多占 2 个。 */
const MAX_CHECKS = 3
const MAX_PATCH_CHECKS = 2

/**
 * 组装第 n 课的温故：
 * 默认是上一集的连续回顾；有个人薄弱项时，把最多 5 句“可替换句”无缝换成补漏句。
 */
export function buildReview(n: number, progress: ReadProgress): FlowUnit[] {
  const review = lessonContent(n)?.review
  if (!review) return []
  const flexCount = review.lines.filter((line) => line.flex).length
  const patches = weakItemIds(progress, n, Math.min(MAX_PATCHES, flexCount))
    .map((id) => patchUnit(id, progress))
    .filter((unit): unit is FlowUnit => Boolean(unit))

  // 可替换的位置里，第一句永远只读不考；所以把它留给最不急的那句补漏。
  const slots = review.lines.map((line, index) => (line.flex ? index : -1)).filter((index) => index >= 0)
  const order = [...slots.filter((index) => index > 0), ...slots.filter((index) => index === 0)]
  const patchAt = new Map<number, { unit: FlowUnit; rank: number }>()
  patches.forEach((unit, rank) => {
    if (rank < order.length) patchAt.set(order[rank], { unit, rank })
  })

  const patchChecks = [...patchAt.entries()].filter(([index, entry]) => index > 0 && entry.rank < MAX_PATCH_CHECKS).length
  let anchorChecksLeft = MAX_CHECKS - patchChecks

  return review.lines.map((line, index) => {
    const patch = patchAt.get(index)
    if (patch) {
      const withCheck = index > 0 && patch.rank < MAX_PATCH_CHECKS
      const itemId = patch.unit.key.slice('patch:'.length)
      return withCheck ? patch.unit : { ...patch.unit, check: undefined, line: cardOf(itemId)?.guess ?? patch.unit.line }
    }
    let check = line.check
    if (check) {
      if (anchorChecksLeft > 0) anchorChecksLeft -= 1
      else check = undefined
    }
    return { key: `review:${n}:${index}`, line: { ja: line.ja, zh: line.zh }, who: line.who, check, patched: false }
  })
}

/** 隔了几天后的 3 分钟热身：最近学完那一集的短文 + 个人补漏句。 */
export function buildWarmup(progress: ReadProgress): FlowUnit[] {
  const last = lastDoneLesson(progress)
  if (!last) return []
  const lesson = lessonContent(last)
  if (!lesson) return []
  const patches = weakItemIds(progress, last + 1, 2)
    .map((id) => patchUnit(id, progress))
    .filter((unit): unit is FlowUnit => Boolean(unit))
  const story = lesson.story.lines.slice(0, 8 - patches.length)
  const [first, second] = lesson.story.checks
  const half = Math.max(0, Math.floor(story.length / 2) - 1)
  const units: FlowUnit[] = story.map((line, index) => ({
    key: `warm:${last}:${index}`,
    line: { ja: line.ja, zh: line.zh },
    who: line.who,
    check: index === half ? first : index === story.length - 1 ? second : undefined,
    patched: false,
  }))
  return [...patches, ...units]
}

export function lessonTitle(n: number): string {
  return SYLLABUS[n - 1]?.title ?? ''
}

export function hasLessonContent(n: number): boolean {
  return LESSONS.some((lesson) => lesson.n === n)
}
