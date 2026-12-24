import { contentRepo, type ContentRepo } from './contentRepo.ts'
import { lessonsOfStation, STATIONS, type Station } from './curriculum.ts'
import { BASELINE_SENTENCE_IDS } from './exams.ts'
import { clearedStationCount, gentleRestTip, isLessonDone, levelOf } from './progress.ts'
import { getPreset } from './registry.ts'
import type { BaselineAnswer, DashboardStats, LevelCounts, NextAction, StationStats, UnitStats, UserProgressState, VocabTier } from './types.ts'

function countLevels(progress: UserProgressState, ids: readonly string[]): LevelCounts {
  const counts: LevelCounts = { total: ids.length, unseen: 0, seen_today: 0, next_day: 0, solid: 0 }
  for (const id of ids) counts[levelOf(progress, id)] += 1
  return counts
}

/** 至少隔天还认得，才算学完。 */
function unit(progress: UserProgressState, id: string, titleZh: string, ids: readonly string[], locked = false): UnitStats {
  const counts = countLevels(progress, ids)
  const started = counts.unseen < counts.total
  const done = counts.next_day + counts.solid === counts.total
  return { id, titleZh, ...counts, status: done ? 'done' : started ? 'in_progress' : locked ? 'locked' : 'not_started' }
}

const idsOf = (items: readonly { id: string }[] | undefined) => (items ?? []).map((item) => item.id)

function nextActionOf(progress: UserProgressState, station: Station, stats: Pick<StationStats, 'lessonsDone' | 'lessonsTotal' | 'recheck' | 'exam'>): NextAction {
  const { examId, examTitleZh } = station
  const { exam, recheck, lessonsDone, lessonsTotal } = stats
  const drill: NextAction = { kind: 'weakness_drill', labelZh: '3 分钟补弱', session: { mode: 'weakness_drill', examId } }
  const needsDrill = exam !== null && exam.weakItemIds.length > 0 && (exam.drilledAt ?? 0) < exam.lastAttemptAt
  if (exam?.passed) {
    if (recheck !== 'due') return { kind: 'done', labelZh: '已达标', session: null }
    // 复查没过：先补再查。
    if (needsDrill && exam.recheckDueAt !== null && exam.lastAttemptAt >= exam.recheckDueAt) return drill
    return { kind: 'recheck', labelZh: `复查一下：${examTitleZh}`, session: { mode: 'exam', examId } }
  }
  if (needsDrill) return drill
  if (exam === null && lessonsDone < lessonsTotal) return { kind: 'lesson', labelZh: progress.completedSessions === 0 ? '开始第一课' : '继续下一课', session: { mode: 'recommended' } }
  return { kind: 'exam', labelZh: examTitleZh, session: { mode: 'exam', examId } }
}

/** 每个数字都能从进度里数出来，没有估算。now 默认取最后一次更新的时间。 */
export function computeDashboardStats(progress: UserProgressState, deps: { repo?: ContentRepo; now?: number } = {}): DashboardStats {
  const { repo = contentRepo, now = progress.updatedAt } = deps
  const { unlockNextGroupRatio } = getPreset(progress.activePresetId)
  const cleared = clearedStationCount(progress)
  const stations = STATIONS.map((station, index): StationStats => {
    const lessons = lessonsOfStation(station, repo)
    const exam = progress.exams[station.examId] ?? null
    const recheck = exam?.recheckPassedAt ? 'passed' : !exam?.recheckDueAt ? 'none' : now >= exam.recheckDueAt ? 'due' : 'scheduled'
    const base = {
      lessonsDone: lessons.filter((lesson) => isLessonDone(progress, lesson, unlockNextGroupRatio)).length,
      lessonsTotal: lessons.length,
      exam,
      recheck,
    } as const
    // 被后面的考试跳过的站不用再补考。
    const skipped = index < cleared && !exam?.passed
    return {
      id: station.id,
      titleZh: station.titleZh,
      examId: station.examId,
      status: index < cleared ? 'cleared' : index === cleared ? 'current' : 'upcoming',
      ...base,
      nextAction: skipped ? { kind: 'done', labelZh: '已跳过', session: null } : nextActionOf(progress, station, base),
    }
  }) as DashboardStats['stations']
  const currentStation = stations[Math.min(cleared, stations.length - 1)]
  const due = stations.find((station) => station.recheck === 'due')

  const scoreOf = (answers: readonly BaselineAnswer[]) => (answers.length === 0 ? null : answers.filter((answer) => answer.correct).length)
  const { before, after } = progress.baselineAnswers
  const tierOf = (tier: VocabTier) => countLevels(progress, idsOf(repo.vocabByTier.get(tier)))
  return {
    modules: {
      kana: countLevels(progress, repo.moduleIds.kana),
      skeleton: countLevels(progress, repo.moduleIds.skeleton),
      vocab: countLevels(progress, repo.moduleIds.vocab),
      reading: countLevels(progress, repo.moduleIds.reading),
    },
    kanaGroups: repo.kana.groups.map((group) =>
      unit(progress, group.id, group.title_zh, idsOf(repo.coreKanaByGroup.get(group.id)), group.order_no > progress.unlockedKanaGroupOrder),
    ),
    skeletonGroups: [...repo.pointsByGroup].map(([no, points]) => unit(progress, String(no), points[0].group_title_zh, idsOf(points))),
    vocabBatches: [...repo.vocabByBatch].map(([no, items]) => unit(progress, String(no), `第 ${no} 批`, idsOf(items))),
    readingLevels: [...repo.passagesByLevel].map(([level, passages]) => unit(progress, String(level), `第 ${level} 级`, idsOf(passages))),
    vocabTiers: { core: tierOf('core'), katakana_skill: tierOf('katakana_skill'), on_demand: tierOf('on_demand') },
    stations,
    currentStation,
    nextAction: due?.nextAction ?? currentStation.nextAction,
    mastery: countLevels(progress, Object.values(repo.moduleIds).flat()),
    baseline: { beforeCorrect: scoreOf(before), afterCorrect: scoreOf(after), total: BASELINE_SENTENCE_IDS.length },
    gentleRestTipZh: gentleRestTip(progress, now),
  }
}
