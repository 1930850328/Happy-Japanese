import { contentRepo } from './contentRepo.ts'
import { LAST_KANA_ORDER, STATIONS } from './curriculum.ts'
import { dayKey } from './days.ts'
import { createInitialProgress, LEVELS, SOLID_DAYS } from './progress.ts'
import type { BaselineAnswer, ExamRecord, ItemProgress, MasteryLevel, StudyModule, UserProgressState } from './types.ts'

/** 接口全部异步，换成后端数据库时调用方不用改。 */
export interface ProgressRepository {
  /** 没有存档时返回 null。 */
  load(): Promise<UserProgressState | null>
  save(progress: UserProgressState): Promise<void>
  clear(): Promise<void>
}

/** localStorage 的最小子集，便于注入和测试。 */
export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function createMemoryStore(): KeyValueStore {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

/** Node 里没有 localStorage；隐私模式下访问它会抛错。两种情况都退回内存。 */
function resolveStore(): KeyValueStore {
  try {
    const store = (globalThis as { localStorage?: KeyValueStore }).localStorage
    if (store) {
      const probe = '__study_probe__'
      store.setItem(probe, '1')
      store.removeItem(probe)
      return store
    }
  } catch {
    // 不可用，走下面的内存实现。
  }
  return createMemoryStore()
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0)
const time = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null)

const isDay = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value)
}
const days = (value: unknown) => [...new Set(Array.isArray(value) ? value.filter(isDay) : [])].sort()
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const knownIds = (value: unknown) => [...new Set(list(value).filter((id): id is string => typeof id === 'string' && contentRepo.moduleById.has(id)))]

/** 旧版没有记日期，证明不了隔天还认得：认得过的一律从「今天认过」重新积累。 */
function upgradeV1(item: Record<string, unknown>): { level: MasteryLevel; distinctDays: string[] } | null {
  if (typeof item.level !== 'string' || !['unseen', 'learning', 'familiar', 'mastered'].includes(item.level)) return null
  const lastSeenAt = time(item.lastSeenAt)
  return {
    level: count(item.correctCount) > 0 ? 'seen_today' : 'unseen',
    distinctDays: count(item.streak) > 0 && lastSeenAt !== null ? [dayKey(lastSeenAt)] : [],
  }
}

function readLevel(item: Record<string, unknown>, version: 1 | 2): { level: MasteryLevel; distinctDays: string[] } | null {
  if (version === 1) return upgradeV1(item)
  const level = LEVELS.find((entry) => entry === item.level)
  return level ? { level, distinctDays: days(item.distinctDays) } : null
}

function parseItem(id: string, module: StudyModule, item: Record<string, unknown>, version: 1 | 2): ItemProgress | null {
  const mastery = readLevel(item, version)
  if (!mastery) return null
  return {
    id, module, ...mastery,
    seenCount: count(item.seenCount),
    correctCount: count(item.correctCount),
    wrongCount: count(item.wrongCount),
    streak: count(item.streak),
    avgRtMs: time(item.avgRtMs),
    hintCount: count(item.hintCount),
    lastSeenAt: time(item.lastSeenAt),
    nextDueAt: time(item.nextDueAt),
    hardEvidencePassed: item.hardEvidencePassed === true,
  }
}

function parseExam(value: unknown): ExamRecord | null {
  if (!isRecord(value)) return null
  const score = (raw: unknown) => Math.min(100, count(raw))
  return {
    passed: value.passed === true,
    passedAt: time(value.passedAt),
    recheckDueAt: time(value.recheckDueAt),
    recheckPassedAt: time(value.recheckPassedAt),
    bestScore: score(value.bestScore),
    lastScore: score(value.lastScore),
    attempts: count(value.attempts),
    lastAttemptAt: count(value.lastAttemptAt),
    weakItemIds: knownIds(value.weakItemIds),
    drilledAt: time(value.drilledAt),
    reflexBadge: value.reflexBadge === true,
  }
}

const parseAnswers = (value: unknown): BaselineAnswer[] =>
  list(value).flatMap((answer) =>
    isRecord(answer) && typeof answer.sentenceId === 'string' && contentRepo.sentenceById.has(answer.sentenceId)
      ? [{ sentenceId: answer.sentenceId, correct: answer.correct === true, answeredAt: count(answer.answeredAt) }]
      : [],
  )

/** 等级必须有日期撑着，改过的存档升不了级；例外是考试加复查都通过的那一站。 */
function supportedLevel(item: ItemProgress, recheckPassed: boolean): MasteryLevel {
  if (item.level === 'solid' && !recheckPassed && item.distinctDays.length < SOLID_DAYS) return item.distinctDays.length > 0 ? 'next_day' : 'seen_today'
  return item.level === 'next_day' && item.distinctDays.length === 0 ? 'seen_today' : item.level
}

function parseRecord(data: unknown): { progress: UserProgressState; droppedItems: number } | null {
  if (!isRecord(data) || (data.version !== 1 && data.version !== 2) || !isRecord(data.items)) return null
  const { version } = data
  const exams: UserProgressState['exams'] = {}
  if (isRecord(data.exams))
    for (const { examId } of STATIONS) {
      const exam = parseExam(data.exams[examId])
      if (exam) exams[examId] = exam
    }
  const recheckPassed = Object.values(exams).some((exam) => exam.recheckPassedAt !== null)
  const items: Record<string, ItemProgress> = {}
  const entries = Object.entries(data.items)
  for (const [id, raw] of entries) {
    const module = contentRepo.moduleById.get(id)
    const item = module && isRecord(raw) ? parseItem(id, module, raw, version) : null
    if (item) items[id] = { ...item, level: supportedLevel(item, recheckPassed) }
  }
  const base = createInitialProgress(count(data.updatedAt))
  const previous = data.previousDay
  const baseline = isRecord(data.baselineAnswers) ? data.baselineAnswers : {}
  const progress: UserProgressState = {
    ...base,
    items,
    completedSessions: count(data.completedSessions),
    totalStudySeconds: count(data.totalStudySeconds),
    todayDate: isDay(data.todayDate) ? data.todayDate : '',
    todaySessionsCount: isDay(data.todayDate) ? count(data.todaySessionsCount) : 0,
    previousDay: isRecord(previous) && isDay(previous.date) ? { date: previous.date, count: count(previous.count) } : null,
    // 旧版没有这一项，用最后更新时间代替，老用户回来也能先热身。
    lastSessionAt: version === 1 ? (count(data.completedSessions) > 0 ? count(data.updatedAt) : null) : time(data.lastSessionAt),
    priorityWarmupIds: knownIds(data.priorityWarmupIds),
    exams,
    baselineAnswers: { before: parseAnswers(baseline.before), after: parseAnswers(baseline.after) },
    unlockedKanaGroupOrder: Math.min(LAST_KANA_ORDER, Math.max(1, Math.floor(count(data.unlockedKanaGroupOrder)))),
    activePresetId: typeof data.activePresetId === 'string' ? data.activePresetId : base.activePresetId,
  }
  return { progress, droppedItems: entries.length - Object.keys(items).length }
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

/** 逐条校验存档；坏掉的单条丢弃，整体格式不认识则返回 null。旧版存档自动升级。 */
export const parseProgress = (raw: string): UserProgressState | null => parseRecord(parseJson(raw))?.progress ?? null

// ---------------------------------------------------------------- 导出与导入

export const EXPORT_APP_ID = 'happy-japanese.study'
export const EXPORT_SCHEMA = 1

/** 给用户存成文件，换设备或清缓存后用 importProgressJson 读回来。 */
export function exportProgressJson(progress: UserProgressState): string {
  return JSON.stringify({ app: EXPORT_APP_ID, schema: EXPORT_SCHEMA, exportedAt: progress.updatedAt, progress }, null, 2)
}

export type ImportResult = { ok: true; progress: UserProgressState; droppedItems: number } | { ok: false; errorZh: string }

/** 只解析，不写入：由界面确认后再保存，坏文件不会碰到现有进度。 */
export function importProgressJson(raw: string): ImportResult {
  const data = parseJson(raw.replace(/^\uFEFF/, ''))
  if (!isRecord(data)) return { ok: false, errorZh: '这个文件不是有效的进度备份。' }
  if (data.app !== EXPORT_APP_ID) return { ok: false, errorZh: '这不是本课程导出的进度备份。' }
  if (data.schema !== EXPORT_SCHEMA) return { ok: false, errorZh: '这份备份来自不同版本，暂时读不了。' }
  const parsed = parseRecord(data.progress)
  if (!parsed) return { ok: false, errorZh: '备份内容不完整，没有导入。' }
  if (parsed.droppedItems > 0 && Object.keys(parsed.progress.items).length === 0) return { ok: false, errorZh: '备份里的学习记录都无法识别，没有导入。' }
  return { ok: true, ...parsed }
}

export const PROGRESS_STORAGE_KEY = 'happy-japanese.study.progress.v1'

export class LocalStorageProgressRepository implements ProgressRepository {
  private readonly store: KeyValueStore
  private readonly key: string

  constructor(store: KeyValueStore = resolveStore(), key: string = PROGRESS_STORAGE_KEY) {
    this.store = store
    this.key = key
  }

  async load(): Promise<UserProgressState | null> {
    const raw = this.store.getItem(this.key)
    if (raw === null) return null
    const progress = parseProgress(raw)
    // 读不懂的存档先留一份底，免得下次保存把它盖掉。
    if (!progress) this.store.setItem(`${this.key}.unreadable`, raw)
    return progress
  }

  /** 空间不足等写入失败会抛出，由界面决定怎么提示。 */
  async save(progress: UserProgressState): Promise<void> {
    this.store.setItem(this.key, JSON.stringify(progress))
  }

  async clear(): Promise<void> {
    this.store.removeItem(this.key)
  }
}
