#!/usr/bin/env node
/**
 * 复习积压模拟：连续学 150 天，到期没复习的不能越积越多，同时新课还得往前走。
 *   node --test scripts/test-study-backlog.mjs
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadStudyEngine } from './load-study-engine.mjs'
import { average, LEARNERS, simulateBacklog } from './simulate-study-backlog.mjs'

const engine = await loadStudyEngine()
const DAYS = 150
/** 一节巩固课最多 28 题；学完还剩的超过它，就说明一天清不掉了。 */
const MAX_LEFT = engine.PRESETS[0].review.consolidation

/** 150 天里至少学到第几课。 */
const MIN_LESSONS = { '全对': 80, '九成对': 60, '八成对': 35, '会遗忘': 60, '会遗忘·每天两课': 100, '会遗忘·学五天歇两天': 40 }

for (const [name, learner] of Object.entries(LEARNERS))
  test(`${name}：150 天积压封顶、不持续上涨，新课照常推进`, (t) => {
    const log = simulateBacklog(engine, learner, DAYS)
    const left = log.map((entry) => entry.left)
    const third = Math.floor(left.length / 3)
    const [middle, late] = [left.slice(third, third * 2), left.slice(third * 2)]
    const { lessons, solid } = log.at(-1)
    t.diagnostic(`学完当天剩余：全程最多 ${Math.max(...left)}，中段平均 ${average(middle).toFixed(1)}，后段平均 ${average(late).toFixed(1)}；学到第 ${lessons} 课，稳了 ${solid} 项`)
    assert.ok(Math.max(...left) <= MAX_LEFT, `有一天学完还剩 ${Math.max(...left)} 项`)
    assert.ok(average(late) <= average(middle) + 5, `后段平均 ${average(late).toFixed(1)}，中段 ${average(middle).toFixed(1)}，还在涨`)
    assert.ok(lessons >= MIN_LESSONS[name], `只学到第 ${lessons} 课`)
    assert.ok(solid > 0)
  })

test('最长的一天也不过分：平时每天一节，不超过 60 题', () => {
  const log = simulateBacklog(engine, LEARNERS['会遗忘'], DAYS)
  assert.ok(Math.max(...log.map((entry) => entry.questions)) <= 60)
  assert.ok(average(log.map((entry) => entry.questions)) <= 40)
})
