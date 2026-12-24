import { contentRepo, isTaughtKana, type ContentRepo } from './contentRepo.ts'
import type { ExamId, StudyModule } from './types.ts'

/** 路线上的一课。内容固定，学没学完由进度推出。 */
export interface Lesson {
  id: string
  track: 'hiragana' | 'katakana' | 'skeleton' | 'vocab' | 'reading'
  module: StudyModule
  titleZh: string
  itemIds: string[]
  /** 假名课所在的组。 */
  groupId?: string
}

/** 一次最多学 6 个字；浊音等变形字攒够 4 个就开一课。 */
const MAX_KANA_PER_LESSON = 6
const MIN_VARIANTS_PER_LESSON = 4
export const SKELETON_POINTS_PER_LESSON = 4
export const VOCAB_WORDS_PER_LESSON = 8
export const PASSAGES_PER_LESSON = 3

/** 尽量均匀地切：11 → 4 4 3，而不是 4 4 3 剩零头。 */
export function chunkEvenly<T>(items: readonly T[], max: number): T[][] {
  const count = Math.ceil(items.length / max)
  return Array.from({ length: count }, (_, index) =>
    items.slice(Math.round((index * items.length) / count), Math.round(((index + 1) * items.length) / count)),
  )
}

/**
 * 每组先上基础字；变形字（じ、が、っ……）攒到后面的组一起上，不和第一批新字挤在一课。
 * h11、k11 没有基础字，拗音直接分成几课。
 */
function kanaLessons(repo: ContentRepo): Lesson[] {
  const lessons: Lesson[] = []
  for (const script of ['hiragana', 'katakana'] as const) {
    const groups = repo.kana.groups.filter((group) => group.script === script)
    const idsOf = (chars: readonly string[]) => chars.flatMap((char) => { const item = repo.kanaByChar.get(char); return item && isTaughtKana(item) ? [item.id] : [] })
    let pending: string[] = []
    groups.forEach((group, index) => {
      const base = idsOf(group.base_chars)
      if (base.length > 0) lessons.push({ id: `${group.id}_base`, track: script, module: 'kana', titleZh: group.title_zh, itemIds: base, groupId: group.id })
      pending.push(...idsOf(group.unlock_variants))
      const next = groups[index + 1]
      const following = next ? idsOf(next.unlock_variants).length : Number.POSITIVE_INFINITY
      if (pending.length < MIN_VARIANTS_PER_LESSON && pending.length + following <= MAX_KANA_PER_LESSON) return
      const parts = chunkEvenly(pending, MAX_KANA_PER_LESSON)
      parts.forEach((itemIds, part) =>
        lessons.push({
          id: `${group.id}_variant${part + 1}`, track: script, module: 'kana', itemIds, groupId: group.id,
          titleZh: base.length > 0 ? '旧字加记号，声音变一变' : `${group.title_zh}（${part + 1}/${parts.length}）`,
        }),
      )
      pending = []
    })
  }
  return lessons
}

function buildCurriculum(repo: ContentRepo): Lesson[] {
  const order = (groupId: string) => repo.groupOrder(groupId)
  const skeleton = [...repo.pointsByGroup].flatMap(([groupNo, points]) => {
    const parts = chunkEvenly(points, SKELETON_POINTS_PER_LESSON)
    return parts.map((part, index): Lesson => ({
      id: `sk_group${groupNo}_${index + 1}`, track: 'skeleton', module: 'skeleton', titleZh: points[0].group_title_zh, itemIds: part.map((point) => point.id),
    }))
  })
  // 例句不含片假名的先学，免得等片假名。
  const core = [...(repo.vocabByTier.get('core') ?? [])].sort(
    (a, b) => Number(order(a.min_kana_group_id) > LAST_HIRAGANA_ORDER) - Number(order(b.min_kana_group_id) > LAST_HIRAGANA_ORDER) || a.batch_no - b.batch_no,
  )
  const vocab = chunkEvenly(core, VOCAB_WORDS_PER_LESSON).map((part, index): Lesson => ({
    id: `vocab_core_${index + 1}`, track: 'vocab', module: 'vocab', titleZh: `核心词 第 ${index + 1} 课`, itemIds: part.map((item) => item.id),
  }))
  const reading = [...repo.passagesByLevel].flatMap(([level, passages]) =>
    chunkEvenly([...passages].sort((a, b) => order(a.min_kana_group_id) - order(b.min_kana_group_id)), PASSAGES_PER_LESSON).map((part, index): Lesson => ({
      id: `reading_l${level}_${index + 1}`, track: 'reading', module: 'reading', titleZh: `真文 L${level} 第 ${index + 1} 课`, itemIds: part.map((passage) => passage.id),
    })),
  )
  return [...kanaLessons(repo), ...skeleton, ...vocab, ...reading]
}

export const LAST_HIRAGANA_ORDER = 11
export const LAST_KANA_ORDER = 22

const cache = new WeakMap<ContentRepo, Lesson[]>()

export function curriculumOf(repo: ContentRepo = contentRepo): readonly Lesson[] {
  const known = cache.get(repo)
  if (known) return known
  const built = buildCurriculum(repo)
  cache.set(repo, built)
  return built
}

// ---------------------------------------------------------------- 四大站

export interface Station {
  id: 'hiragana' | 'kana_all' | 'skeleton' | 'reading'
  titleZh: string
  examId: ExamId
  examTitleZh: string
  tracks: Lesson['track'][]
}

export const STATIONS: readonly [Station, Station, Station, Station] = [
  { id: 'hiragana', titleZh: '平假名', examId: 'exam_hiragana', examTitleZh: '平假名脱盲考', tracks: ['hiragana'] },
  { id: 'kana_all', titleZh: '片假名', examId: 'exam_kana_all', examTitleZh: '假名总毕业考', tracks: ['katakana'] },
  { id: 'skeleton', titleZh: '句子骨架', examId: 'exam_skeleton', examTitleZh: '核心骨架过关考', tracks: ['skeleton'] },
  { id: 'reading', titleZh: '核心词和真文', examId: 'exam_reading', examTitleZh: '真文裸读毕业考', tracks: ['vocab', 'reading'] },
]

export const lessonsOfStation = (station: Station, repo: ContentRepo = contentRepo) =>
  curriculumOf(repo).filter((lesson) => station.tracks.includes(lesson.track))
