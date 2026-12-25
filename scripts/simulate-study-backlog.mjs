#!/usr/bin/env node
/**
 * 多天模拟：一个人每天照推荐路线学，复习会不会越积越多。
 *   node scripts/simulate-study-backlog.mjs [天数] [场景名]
 * 场景里的答对率和遗忘速度是假设，不是真实用户数据。
 */
import { pathToFileURL } from 'node:url'
import { loadStudyEngine } from './load-study-engine.mjs'

const DAY = 86_400_000

/** recall(次数, 隔了几天)：这一项这次认得的概率。 */
export const LEARNERS = {
  '全对': { perDay: 1, recall: () => 1 },
  '九成对': { perDay: 1, recall: () => 0.9 },
  '八成对': { perDay: 1, recall: () => 0.8 },
  '会遗忘': { perDay: 1, recall: forgetting },
  '会遗忘·每天两课': { perDay: 2, recall: forgetting },
  '会遗忘·学五天歇两天': { perDay: 1, restDays: [5, 6], recall: forgetting },
}

/** 指数遗忘：每多隔天答对一次，记得的时间约翻一倍多；当天刚看过的按 95% 算。 */
function forgetting(days, elapsed) {
  return elapsed <= 0 ? 0.95 : 0.97 * 2 ** (-elapsed / (6 * 2.3 ** Math.max(0, days - 1)))
}

/** 返回每天的 { due, left, questions, lessons, step }：开课前到期几项、学完还剩几项。 */
export function simulateBacklog(engine, learner, days, { presetId = 'balanced_ladder', seed = 'backlog' } = {}) {
  const { contentRepo: repo, createRng, createInitialProgress, getPreset, startOfDay, isDue, buildSessionPlan, applyExerciseResult, toExerciseResult, applyAnswer, parkForWarmup, completeSession, curriculumOf, isLessonDone, nextLesson } = engine
  const start = new Date(2027, 0, 4, 10).getTime()
  const preset = getPreset(presetId)
  const rng = createRng(seed)
  let progress = createInitialProgress(start, preset.id)
  const log = []
  const lessonsLeft = (tracks) => curriculumOf().filter((lesson) => tracks.includes(lesson.track) && !isLessonDone(progress, lesson, preset.unlockNextGroupRatio)).length
  const isKanaMainDone = () => lessonsLeft(['hiragana', 'katakana']) === 0
  for (let day = 0; day < days; day += 1) {
    if (learner.restDays?.includes(day % 7)) continue
    let now = startOfDay(start, day) + 10 * 3_600_000
    const dueCount = () => Object.values(progress.items).filter((item) => isDue(item, now) && repo.moduleById.has(item.id)).length
    const entry = { day: day + 1, due: dueCount(), questions: 0, seconds: 0, steps: [], strayInKanaStage: 0 }
    for (let round = 0; round < learner.perDay; round += 1) {
      let plan = buildSessionPlan({ mode: 'recommended', now }, progress, preset)
      const startedAt = now
      if (nextLesson(progress, preset)?.module === 'kana' && !isKanaMainDone()) entry.strayInKanaStage += plan.exercises.filter((exercise) => exercise.module !== 'kana').length
      for (let index = 0; index < plan.exercises.length; index += 1) {
        const exercise = plan.exercises[index]
        const missed = exercise.isExposure ? [] : exercise.itemIds.filter((id) => {
          const item = progress.items[id]
          const elapsed = item?.lastSeenAt ? Math.round((startOfDay(now) - startOfDay(item.lastSeenAt)) / DAY) : 0
          return rng.next() >= learner.recall(item?.distinctDays.length ?? 0, elapsed)
        })
        now += 8000
        entry.questions += 1
        const correct = missed.length === 0
        progress = applyExerciseResult(progress, toExerciseResult(exercise, { correct, answeredAt: now, rtMs: 1500, wrongItemIds: missed }))
        const checked = applyAnswer(plan, exercise.id, correct)
        plan = checked.plan
        progress = parkForWarmup(progress, checked.parkedItemIds)
      }
      entry.steps.push(plan.step ?? (plan.isComeback ? 'comeback' : 'none'))
      progress = completeSession(progress, { seconds: (now - startedAt) / 1000, now, step: plan.step })
    }
    entry.left = dueCount()
    entry.lessons = curriculumOf().filter((lesson) => isLessonDone(progress, lesson, preset.unlockNextGroupRatio)).length
    entry.hiraganaDone = lessonsLeft(['hiragana']) === 0
    entry.kanaDone = isKanaMainDone()
    entry.solid = Object.values(progress.items).filter((item) => item.level === 'solid').length
    log.push(entry)
  }
  return log
}

export const average = (values) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)

/** 第几天达到某个状态；没达到为 null。 */
export const dayOf = (log, test) => log.find(test)?.day ?? null

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const days = Number(process.argv[2] ?? 150)
  const engine = await loadStudyEngine()
  const countOf = (track) => engine.curriculumOf().filter((lesson) => lesson.track === track).length
  console.log(`路线：平假名 ${countOf('hiragana')} 课，片假名 ${countOf('katakana')} 课，句子 ${countOf('skeleton')} 课，词 ${countOf('vocab')} 课，真文 ${countOf('reading')} 课，共 ${engine.curriculumOf().length} 课`)
  for (const [name, learner] of Object.entries(LEARNERS)) {
    if (process.argv[3] && process.argv[3] !== name) continue
    const log = simulateBacklog(engine, learner, days)
    console.log(`\n${name}：第 ${log.at(-1).day} 天学到第 ${log.at(-1).lessons} 课，稳了 ${log.at(-1).solid} 项，每天平均 ${average(log.map((entry) => entry.questions)).toFixed(0)} 题，巩固课占 ${Math.round(average(log.map((entry) => average(entry.steps.map((step) => Number(step === 'consolidation'))))) * 100)}%`)
    console.log(`  平假名第 ${dayOf(log, (entry) => entry.hiraganaDone) ?? '—'} 天学完，两套假名第 ${dayOf(log, (entry) => entry.kanaDone) ?? '—'} 天学完；最长一天 ${Math.max(...log.map((entry) => entry.questions))} 题`)
    const size = 15
    for (let at = 0; at < log.length; at += size) {
      const part = log.slice(at, at + size)
      console.log(`  第 ${String(part[0].day).padStart(3)}–${String(part.at(-1).day).padStart(3)} 天  开课前到期 ${average(part.map((entry) => entry.due)).toFixed(1).padStart(5)}  学完剩 ${average(part.map((entry) => entry.left)).toFixed(1).padStart(5)}（最多 ${Math.max(...part.map((entry) => entry.left))}）  已学 ${part.at(-1).lessons} 课`)
    }
  }
}
