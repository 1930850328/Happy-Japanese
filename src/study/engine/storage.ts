import { contentRepo } from './contentRepo.ts'
import { createInitialProgress, LAST_KANA_ORDER, LEVELS } from './progress.ts'
import type { ItemProgress, UserProgressState } from './types.ts'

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

/** 逐条校验存档；坏掉的单条丢弃，整体不是本版本格式则返回 null。 */
export function parseProgress(raw: string): UserProgressState | null {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(data) || data.version !== 1 || !isRecord(data.items)) return null
  const items: Record<string, ItemProgress> = {}
  for (const [id, item] of Object.entries(data.items)) {
    const module = contentRepo.moduleById.get(id)
    const level = isRecord(item) ? LEVELS.find((entry) => entry === item.level) : undefined
    if (!module || !level || !isRecord(item)) continue
    items[id] = {
      id, module, level,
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
  const base = createInitialProgress(count(data.updatedAt))
  return {
    ...base,
    items,
    completedSessions: count(data.completedSessions),
    totalStudySeconds: count(data.totalStudySeconds),
    unlockedKanaGroupOrder: Math.min(LAST_KANA_ORDER, Math.max(1, Math.floor(count(data.unlockedKanaGroupOrder)))),
    activePresetId: typeof data.activePresetId === 'string' ? data.activePresetId : base.activePresetId,
  }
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
