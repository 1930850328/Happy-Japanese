import {
  getPreset, lessonsOfStation, nextLesson, STATIONS, type DashboardStats, type ExamId, type Lesson, type StationStats, type UserProgressState,
} from '../engine/index.ts'
import { sessionUrl } from './sessionParams.ts'

export interface NextStep {
  /** 下一步所在的站，首页默认展开它。 */
  station: StationStats
  stationNo: number
  /** 推荐路线上的下一课；全部学完为 null。 */
  lesson: Lesson | null
  /** 在所属站里是第几课。 */
  lessonNo: number
  /** 这一站的课都学完、还没考过时，下一步是考试（或考前补弱）。 */
  exam: { label: string; url: string } | null
}

export const examUrl = (examId: ExamId) => sessionUrl('exam', { examId })
export const drillUrl = (examId: ExamId) => sessionUrl('weakness_drill', { examId })

export function findNextStep(stats: DashboardStats, progress: UserProgressState): NextStep {
  const lesson = nextLesson(progress, getPreset(progress.activePresetId))
  const current = stats.currentStation
  const examReady = !current.exam?.passed && current.status === 'current' && current.lessonsDone === current.lessonsTotal
  const at = lesson && !examReady ? STATIONS.findIndex((station) => station.tracks.includes(lesson.track)) : stats.stations.indexOf(current)
  const { nextAction } = current
  return {
    station: stats.stations[at],
    stationNo: at + 1,
    lesson,
    lessonNo: lesson ? lessonsOfStation(STATIONS[at]).indexOf(lesson) + 1 : 0,
    exam: !examReady ? null
      : nextAction.kind === 'weakness_drill' ? { label: '3 分钟定向补弱', url: drillUrl(current.examId) }
      : { label: `去考：${STATIONS[at].examTitleZh}`, url: examUrl(current.examId) },
  }
}

/** 一课都没学、一场都没考：看到的是给新人的首页。 */
export const isFirstVisit = (progress: UserProgressState) => progress.completedSessions === 0 && Object.keys(progress.exams).length === 0

/** 学之前留过底，而且上次对比之后又考过了一站：可以再比一次。 */
export function canCompareBaseline({ baselineAnswers: { before, after }, exams }: UserProgressState): boolean {
  const comparedAt = after[0]?.answeredAt ?? 0
  return before.length > 0 && Object.values(exams).some((exam) => (exam.passedAt ?? 0) > comparedAt)
}
