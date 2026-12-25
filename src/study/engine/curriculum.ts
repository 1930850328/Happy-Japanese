import type { KanaItem } from '../../generated/content/types.ts'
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

/**
 * 变形字（浊音、小字）攒够 min 个就开一课，一课最多 max 个。
 * 片假名的浊音规则和平假名一样，第二遍学得快，所以一课多放几个。
 */
const VARIANTS_PER_LESSON = { hiragana: { min: 4, max: 6 }, katakana: { min: 8, max: 9 } } as const
/** 拗音是两个旧字拼起来的，规律整齐，一课放 10 个。 */
const GLIDES_PER_LESSON = 10
/** 片假名的小字组合，先学外来语里最常见的这 16 个，分两课。 */
const COMMON_KATAKANA_GLIDES = [
  ['キャ', 'シャ', 'シュ', 'ショ', 'チャ', 'ニュ', 'ジャ', 'ジュ'],
  ['ジョ', 'リュ', 'ファ', 'フィ', 'フェ', 'フォ', 'ティ', 'チェ'],
]
const KATAKANA_GLIDE_GROUP = 'k11'
/** 其余少见的外来音，学完这么多节骨架课后各插一课。例句和短文里都没有它们，晚学不耽误读。 */
const RARE_GLIDES_AFTER_SKELETON = [4, 8]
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

/** 少见的外来音：不算假名主体，推迟到句子阶段学。 */
export const isDeferredKana = (item: KanaItem) =>
  item.group_id === KATAKANA_GLIDE_GROUP && isTaughtKana(item) && !COMMON_KATAKANA_GLIDES.some((chars) => chars.includes(item.char))

function katakanaGlideLessons(repo: ContentRepo): { common: Lesson[]; rare: Lesson[] } {
  const taught = repo.coreKanaByGroup.get(KATAKANA_GLIDE_GROUP) ?? []
  const lesson = (track: Lesson['track'], titleZh: string, no: number, itemIds: string[]): Lesson =>
    ({ id: `${KATAKANA_GLIDE_GROUP}_variant${no}`, track, module: 'kana', titleZh, itemIds, groupId: KATAKANA_GLIDE_GROUP })
  const common = COMMON_KATAKANA_GLIDES.map((chars) => chars.flatMap((char) => taught.find((item) => item.char === char)?.id ?? [])).filter((ids) => ids.length > 0)
  const rare = chunkEvenly(taught.filter(isDeferredKana).map((item) => item.id), Math.ceil(taught.filter(isDeferredKana).length / RARE_GLIDES_AFTER_SKELETON.length))
  return {
    common: common.map((ids, index) => lesson('katakana', `常用的小字拼音（${index + 1}/${common.length}）`, index + 1, ids)),
    rare: rare.map((ids, index) => lesson('skeleton', `少见的外来音（${index + 1}/${rare.length}）`, common.length + index + 1, ids)),
  }
}

/**
 * 每组先上基础字；变形字（じ、が、っ……）攒到后面的组一起上，不和第一批新字挤在一课。
 * h11 没有基础字，拗音直接分成几课；k11 另外排，见 katakanaGlideLessons。
 */
function kanaLessons(repo: ContentRepo): Lesson[] {
  const lessons: Lesson[] = []
  for (const script of ['hiragana', 'katakana'] as const) {
    const groups = repo.kana.groups.filter((group) => group.script === script && group.id !== KATAKANA_GLIDE_GROUP)
    const idsOf = (chars: readonly string[]) => chars.flatMap((char) => { const item = repo.kanaByChar.get(char); return item && isTaughtKana(item) ? [item.id] : [] })
    let pending: string[] = []
    groups.forEach((group, index) => {
      const base = idsOf(group.base_chars)
      if (base.length > 0) lessons.push({ id: `${group.id}_base`, track: script, module: 'kana', titleZh: group.title_zh, itemIds: base, groupId: group.id })
      pending.push(...idsOf(group.unlock_variants))
      const next = groups[index + 1]
      const following = next ? idsOf(next.unlock_variants).length : Number.POSITIVE_INFINITY
      const { min, max } = base.length > 0 ? VARIANTS_PER_LESSON[script] : { min: 1, max: GLIDES_PER_LESSON }
      if (pending.length < min && pending.length + following <= max) return
      const parts = chunkEvenly(pending, max)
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
  const glides = katakanaGlideLessons(repo)
  // 从后往前插，前面的位置不会被挤动。
  glides.rare.map((lesson, index) => ({ lesson, at: RARE_GLIDES_AFTER_SKELETON[index] })).reverse().forEach(({ lesson, at }) => skeleton.splice(at, 0, lesson))
  return [...kanaLessons(repo), ...glides.common, ...skeleton, ...vocab, ...reading]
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
