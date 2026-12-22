import { contentRepo, type ContentRepo } from './contentRepo.ts'
import { levelOf } from './progress.ts'
import type { DashboardStats, LevelCounts, Milestone, UnitStats, UserProgressState } from './types.ts'

/**
 * 覆盖率估算的全部参数。起点 31% 和终点 96% 是产品给定值；
 * 中间怎么分（骨架 35 分、词表 30 分、越靠前越值钱）是设计假设，有了真实语料统计后改这里即可。
 */
export const COVERAGE_MODEL = {
  base: 31,
  skeletonGain: 35,
  vocabGain: 30,
  /** 每往后一组骨架，价值乘以这个数。 */
  skeletonDecay: 0.88,
  /** 每往后一批词，价值乘以这个数。 */
  vocabDecay: 0.78,
  credit: { unseen: 0, learning: 0.1, familiar: 0.6, mastered: 1 },
} as const

const MILESTONE_RATIO = 0.8

function countLevels(progress: UserProgressState, ids: readonly string[]): LevelCounts {
  const counts: LevelCounts = { total: ids.length, unseen: 0, learning: 0, familiar: 0, mastered: 0 }
  for (const id of ids) counts[levelOf(progress, id)] += 1
  return counts
}

function unit(progress: UserProgressState, id: string, titleZh: string, ids: readonly string[], locked = false): UnitStats {
  const counts = countLevels(progress, ids)
  const started = counts.unseen < counts.total
  const done = counts.familiar + counts.mastered === counts.total
  return { id, titleZh, ...counts, status: done ? 'done' : started ? 'in_progress' : locked ? 'locked' : 'not_started' }
}

/** 各单元完成度按递减权重加权平均，0..1。 */
function weightedShare(units: readonly UnitStats[], decay: number): number {
  const { credit } = COVERAGE_MODEL
  let sum = 0
  let total = 0
  units.forEach((entry, index) => {
    const weight = decay ** index
    total += weight
    sum += (weight * (entry.learning * credit.learning + entry.familiar * credit.familiar + entry.mastered * credit.mastered)) / entry.total
  })
  return total === 0 ? 0 : sum / total
}

const idsOf = (items: readonly { id: string }[] | undefined) => (items ?? []).map((item) => item.id)

export function computeDashboardStats(progress: UserProgressState, repo: ContentRepo = contentRepo): DashboardStats {
  const kanaGroups = repo.kana.groups.map((group) =>
    unit(progress, group.id, group.title_zh, idsOf(repo.coreKanaByGroup.get(group.id)), group.order_no > progress.unlockedKanaGroupOrder),
  )
  const skeletonGroups = [...repo.pointsByGroup].map(([no, points]) => unit(progress, String(no), points[0].group_title_zh, idsOf(points)))
  const vocabBatches = [...repo.vocabByBatch].map(([no, items]) => unit(progress, String(no), `第 ${no} 批`, idsOf(items)))
  const readingLevels = [...repo.passagesByLevel].map(([level, passages]) => unit(progress, String(level), `第 ${level} 级`, idsOf(passages)))

  const model = COVERAGE_MODEL
  const coverage =
    model.base +
    model.skeletonGain * weightedShare(skeletonGroups, model.skeletonDecay) +
    model.vocabGain * weightedShare(vocabBatches, model.vocabDecay)
  const coveragePercent = Math.round(coverage * 10) / 10

  // 八成稳住就算到达：偶尔忘掉一两个，不该把里程碑整个收回去。
  const steady = (units: readonly UnitStats[]) => {
    const total = units.reduce((sum, entry) => sum + entry.total, 0)
    return units.reduce((sum, entry) => sum + entry.familiar + entry.mastered, 0) >= total * MILESTONE_RATIO
  }
  const milestones: Milestone[] = [
    { id: 'start', titleZh: '出发：汉字本来就看得懂一部分', reached: true },
    { id: 'first_words', titleZh: '第一次读懂整个日文词', reached: steady(kanaGroups.slice(0, 1)) },
    { id: 'hiragana', titleZh: '平假名全部认熟', reached: steady(kanaGroups.slice(0, 11)) },
    { id: 'katakana', titleZh: '片假名全部认熟', reached: steady(kanaGroups) },
    { id: 'not_fooled', titleZh: '是不是、做没做，不再看反', reached: steady(skeletonGroups.slice(0, 3)) },
    { id: 'skeleton', titleZh: '句子的骨架全部看清', reached: steady(skeletonGroups) },
    { id: 'daily', titleZh: '日常内容大半能直接读', reached: coveragePercent >= 85 },
    { id: 'raw', titleZh: '真日文基本能自己读', reached: coveragePercent >= 95 && steady(readingLevels) },
  ]
  const firstMissing = milestones.findIndex((item) => !item.reached)
  return {
    modules: {
      kana: countLevels(progress, repo.moduleIds.kana),
      skeleton: countLevels(progress, repo.moduleIds.skeleton),
      vocab: countLevels(progress, repo.moduleIds.vocab),
      reading: countLevels(progress, repo.moduleIds.reading),
    },
    kanaGroups,
    skeletonGroups,
    vocabBatches,
    readingLevels,
    coveragePercent,
    milestones,
    currentMilestone: milestones[firstMissing < 0 ? milestones.length - 1 : firstMissing - 1],
    nextMilestone: firstMissing < 0 ? null : milestones[firstMissing],
  }
}
