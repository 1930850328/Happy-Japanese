import { readFile } from 'node:fs/promises'

import { expect, test, type Page } from '@playwright/test'

/** 会话快照存在 sessionStorage 里，测试据此知道每题的正确答案。 */
interface Snapshot { index: number; log: { correct: boolean }[]; plan: { exercises: Record<string, any>[]; easterEgg: unknown } } // eslint-disable-line @typescript-eslint/no-explicit-any

const PROGRESS_KEY = 'happy-japanese.study.progress.v1'
const SESSION_KEY = 'happy-japanese.study.session.v3'

const snapshot = async (page: Page): Promise<Snapshot> => JSON.parse((await page.evaluate((key) => sessionStorage.getItem(key), SESSION_KEY))!)
const primary = (page: Page) => page.locator('.st-dock .st-btn.is-primary')

async function shot(page: Page, name: string) {
  if (process.env.STUDY_SHOTS) await page.screenshot({ path: `${process.env.STUDY_SHOTS}/${name}.png` })
}

/** 直接写入一份存档再打开页面。 */
async function seed(page: Page, progress: Record<string, unknown>) {
  await page.goto('/study')
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [PROGRESS_KEY, JSON.stringify({ version: 2, items: {}, completedSessions: 1, updatedAt: Date.now(), lastSessionAt: Date.now(), ...progress })])
  await page.reload()
}
const saved = async (page: Page) => JSON.parse((await page.evaluate((key) => localStorage.getItem(key), PROGRESS_KEY))!)

/** 零横向溢出；按钮和链接的热区不小于 44px（正文内嵌的可点文字除外）。 */
async function checkLayout(page: Page, where: string) {
  // 等入场动画真正结束再量，比固定等待又快又准；一直循环的光标闪烁不算。
  const problems = await page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve))
    await Promise.allSettled(document.getAnimations().filter((item) => item.effect?.getComputedTiming().endTime !== Infinity).map((item) => item.finished))
    const issues: string[] = []
    if (document.documentElement.scrollWidth > window.innerWidth) issues.push(`页面横向溢出 ${document.documentElement.scrollWidth}`)
    for (const node of document.querySelectorAll('.st-body')) if (node.scrollWidth > node.clientWidth + 1) issues.push(`正文横向溢出 ${node.scrollWidth}`)
    for (const node of document.querySelectorAll<HTMLElement>('.st-root button, .st-root a, .st-root summary')) {
      const box = node.getBoundingClientRect()
      if (box.width === 0 || node.closest('.st-fine')) continue
      if (box.height < 43.5 || box.width < 43.5) issues.push(`热区过小 ${node.textContent?.slice(0, 12)} ${Math.round(box.width)}x${Math.round(box.height)}`)
      if (box.width > window.innerWidth) issues.push(`比屏幕宽 ${node.textContent?.slice(0, 12)}`)
    }
    return [...new Set(issues)]
  })
  expect(problems, where).toEqual([])
}

async function pickOption(page: Page, exercise: Snapshot['plan']['exercises'][number], right: boolean) {
  const index = exercise.options.findIndex((option: { id: string }) => (option.id === exercise.answerId) === right)
  await page.locator('.st-choice').nth(index).click()
}

async function pickMeaning(page: Page, exercise: Snapshot['plan']['exercises'][number], right: boolean) {
  const { correctIndex, options } = exercise.meaningStep
  await page.locator('.st-choice').nth(right ? correctIndex : (correctIndex + 1) % options.length).click()
}

async function tapEvidence(page: Page, exercise: Snapshot['plan']['exercises'][number], wanted: number[]) {
  const tappable = exercise.segments.filter((item: { clickable: boolean }) => item.clickable)
  for (const at of wanted) await page.locator('.st-seg.is-tappable').nth(tappable.findIndex((item: { index: number }) => item.index === at)).click()
  await page.waitForTimeout(300)
  await primary(page).click()
}
const evidenceOf = (exercise: Snapshot['plan']['exercises'][number]): number[] => exercise.targetSegmentIndexes.filter((at: number) => exercise.segments[at].clickable)

/** 考试一题：答完不揭晓，自动进下一题。 */
async function solveExam(page: Page, right: boolean) {
  const { index, plan } = await snapshot(page)
  const exercise = plan.exercises[index]
  await expect(page.locator('.st-hints, .st-text-btn, .st-stage .st-icon-btn')).toHaveCount(0)
  if (exercise.meaningStep) {
    await pickMeaning(page, exercise, right)
    await expect(page.locator('.st-meaning')).toHaveCount(0)
    await tapEvidence(page, exercise, evidenceOf(exercise))
  } else if (exercise.kind === 'kana_word_sprint') {
    const [word] = exercise.words
    const at = word.options.findIndex((option: { id: string }) => (option.id === word.answerId) === right)
    await page.locator('.st-choice').nth(at).click()
  } else await pickOption(page, exercise, right)
  await expect(page.locator('.is-answer, .is-picked-wrong, .is-evidence, .st-verdict')).toHaveCount(0)
  await expect.poll(async () => (await snapshot(page)).index).toBe(index + 1)
}

async function sitExam(page: Page, examId: string, wrong: (exercise: Snapshot['plan']['exercises'][number], index: number) => boolean) {
  await expect(page.getByRole('button', { name: '开始考试' })).toBeVisible()
  await checkLayout(page, `${examId} 开考前`)
  await shot(page, `${examId}-intro`)
  // 刚出现的按钮有 280ms 防误触。
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: '开始考试' }).click()
  const { plan } = await snapshot(page)
  const seen = new Set<string>()
  for (const [index, exercise] of plan.exercises.entries()) {
    if (!seen.has(exercise.kind)) { seen.add(exercise.kind); await checkLayout(page, `${examId} ${exercise.kind}`); await shot(page, `${examId}-${exercise.kind}`) }
    await solveExam(page, !wrong(exercise, index))
  }
  await expect(page.locator('.st-score')).toBeVisible()
  await checkLayout(page, `${examId} 成绩`)
  await shot(page, `${examId}-result`)
}

/** 做完当前这题并进入下一题。 */
async function solve(page: Page, right: boolean, label: string): Promise<string> {
  const { index, plan } = await snapshot(page)
  const exercise = plan.exercises[index]
  const kind: string = exercise.kind
  await checkLayout(page, `${kind} 作答前`)
  await shot(page, `${label}-${kind}-1`)
  switch (kind) {
    case 'kana_intro': case 'skeleton_contrast':
      break
    case 'reading_guided':
      if (!right) {
        for (const button of await page.locator('.st-hints button').all()) await button.click()
        if (await page.locator('.st-fold-all').count()) await page.locator('.st-fold-all').click()
        await checkLayout(page, `${kind} 展开全部提示`)
        await shot(page, `${label}-${kind}-2`)
      }
      break
    case 'kana_font_hunt':
      if (right) for (const target of exercise.targetIndexes) await page.locator('.st-sign').nth(target).click()
      else await primaryOrPlain(page)
      break
    case 'kana_romaji_input':
      if (right) { await page.keyboard.type(exercise.romaji); await page.keyboard.press('Enter') }
      else await page.locator('.st-keypad button').filter({ hasNotText: new RegExp(`^${exercise.romaji}$`) }).first().click()
      break
    case 'kana_word_sprint':
      for (const [at, word] of exercise.words.entries()) {
        await expect(page.locator('.st-sprint-word')).toHaveText(word.surface)
        if (at === 0) { await page.keyboard.type(word.romaji); await page.keyboard.press('Enter') }
        else await page.locator('.st-choice', { hasText: new RegExp(`^${word.romaji.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).click()
      }
      break
    case 'skeleton_evidence': case 'reading_spot_check': {
      if (exercise.meaningStep) {
        // 第一步只判意思：句子还不能点，也没有确认按钮。
        await expect(page.locator('.st-seg.is-tappable')).toHaveCount(0)
        await expect(primary(page)).toHaveCount(0)
        await pickMeaning(page, exercise, right)
        await expect(page.locator('.st-meaning')).toContainText(right ? '意思对了' : '其实是')
        await checkLayout(page, `${kind} 第二步`)
        await shot(page, `${label}-${kind}-step2`)
      }
      const wanted = right ? exercise.targetSegmentIndexes.filter((at: number) => exercise.segments[at].clickable) : [exercise.segments.find((item: any) => item.clickable && !exercise.targetSegmentIndexes.includes(item.index))?.index ?? exercise.targetSegmentIndexes[0]] // eslint-disable-line @typescript-eslint/no-explicit-any
      await tapEvidence(page, exercise, wanted)
      break
    }
    default:
      await pickOption(page, exercise, right)
  }
  if (!exercise.isExposure) {
    await expect(page.locator('.st-verdict')).toBeVisible()
    expect((await snapshot(page)).log.at(-1)?.correct, kind).toBe(right || (kind === 'kana_word_sprint'))
    await checkLayout(page, `${kind} 作答后`)
    await shot(page, `${label}-${kind}-2`)
  }
  await page.waitForTimeout(300)
  await primary(page).click()
  return kind
}
const primaryOrPlain = async (page: Page) => { await page.waitForTimeout(300); await page.locator('.st-dock .st-btn').click() }

async function runSession(page: Page, url: string, right: boolean, label = url.replace(/\W+/g, '-')) {
  await page.goto(url)
  await expect(page.locator('.st-stage')).toBeVisible()
  const { plan } = await snapshot(page)
  const kinds: string[] = []
  // 出关检验答错会插回队尾，题数以最新的快照为准。
  for (let at = 0; at < (await snapshot(page)).plan.exercises.length; at += 1) kinds.push(await solve(page, right, label))
  if (plan.easterEgg) {
    await expect(page.locator('.st-egg')).toBeVisible()
    await checkLayout(page, '彩蛋')
    await shot(page, `${label}-egg`)
    await primary(page).click()
  }
  await expect(page.locator('.st-result h1')).toBeVisible()
  await checkLayout(page, '结算')
  await shot(page, `${label}-result`)
  return kinds
}

test.describe('日语只读课 · 新版 /study', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  let errors: string[]
  test.beforeEach(({ page }) => {
    errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('Failed to load resource')) errors.push(message.text()) })
  })
  test.afterEach(() => expect(errors).toEqual([]))

  for (const right of [true, false])
    test(`全景体验 10 题走通（全${right ? '对' : '错'}）`, async ({ page }) => {
      test.setTimeout(60_000)
      const kinds = await runSession(page, '/study/session?mode=mixed_showcase', right, `show-${right}`)
      expect(kinds).toHaveLength(10)
      expect((await saved(page)).completedSessions).toBe(1)
      await page.getByRole('link', { name: '继续下一课' }).click()
      await expect(page).toHaveURL(/mode=recommended/)
    })

  const DRILLS = [
    'mode=recommended', 'mode=kana_group&groupId=h03&kind=kana_choice', 'mode=kana_group&groupId=k10&kind=kana_romaji_input',
    'mode=kana_group&groupId=k09&kind=kana_word_sprint', 'mode=kana_group&groupId=h11&kind=kana_font_hunt',
    'mode=vocab_batch&category=kana_written_kanji', 'mode=vocab_batch&tier=katakana_skill', 'mode=skeleton_group&groupNo=5', 'mode=reading_level&level=3',
  ]
  for (const [at, query] of DRILLS.entries())
    test(`练习走通：${query}`, async ({ page }) => {
      test.setTimeout(75_000)
      await runSession(page, `/study/session?${query}`, at % 2 === 0)
    })

  test('刷新后接着做，不重复计分；坏地址给出口', async ({ page }) => {
    test.setTimeout(60_000)
    await page.goto('/study/session?mode=mixed_showcase')
    await expect(page.locator('.st-stage')).toBeVisible()
    await solve(page, true, 'r')
    await solve(page, true, 'r')
    const before = await snapshot(page)
    await page.reload()
    await expect(page.locator('.st-bar-count')).toHaveText('3/10')
    expect((await snapshot(page)).plan).toEqual(before.plan)
    // 答完还没点继续就刷新：直接到下一题。
    const { plan, index } = await snapshot(page)
    await pickOption(page, plan.exercises[index], true)
    await page.reload()
    await expect(page.locator('.st-bar-count')).toHaveText('4/10')
    for (const bad of ['mode=nope', 'mode=kana_group&groupId=zz', 'mode=kana_group&groupId=h01&kind=reading_guided', 'mode=skeleton_group', 'mode=vocab_batch&batchNo=99', 'mode=reading_level&level=9', 'mode=exam', 'mode=exam&examId=nope', 'mode=vocab_batch&tier=x', 'mode=reading_level&passageId=rd_406']) {
      await page.goto(`/study/session?${bad}`)
      await expect(page.getByRole('heading', { name: '没找到这节练习' }), bad).toBeVisible()
    }
  })

  test('第一次来：先猜一句建立信任，只有一个主按钮，直达第 1 课', async ({ page }) => {
    await page.goto('/study')
    await expect(page.locator('.st-trial')).toBeVisible()
    await checkLayout(page, '新人首屏')
    await shot(page, 'first')
    await expect(page.locator('.st-btn.is-primary')).toHaveCount(1)
    // 不用滚动就能看到题目和主按钮，且不被底部导航挡住。
    const [go, nav] = [await page.locator('.st-btn.is-primary').boundingBox(), await page.locator('.st-nav').boundingBox()]
    expect(go!.y + go!.height).toBeLessThan(nav!.y)
    // 技术开关、目录、覆盖率都不在眼前。
    await expect(page.getByRole('button', { name: /标准阶梯|速刷检验版/ })).toHaveCount(0)
    await expect(page.locator('.st-unit')).toHaveCount(0)
    await expect(page.locator('main')).not.toContainText(/覆盖率|\d%/)
    await page.locator('.st-trial').getByRole('button', { name: '爸爸喝酒。' }).click()
    await expect(page.locator('.st-trial-answer')).toContainText('其实是：爸爸不喝酒。')
    await expect(page.locator('.st-trial-ja mark')).toHaveText('ない')
    await checkLayout(page, '新人首屏 揭晓')
    await shot(page, 'first-answer')
    if (process.env.STUDY_SHOTS) await page.screenshot({ path: `${process.env.STUDY_SHOTS}/first-full.png`, fullPage: true })
    await expect(page.locator('.st-facts')).toContainText('不考听、说、写')
    await expect(page.locator('.st-facts')).toContainText('没有每日上限')
    await expect(page.locator('.st-station')).toHaveCount(4)
    await expect(page.locator('.st-station.is-open')).toHaveCount(0)
    await page.getByRole('link', { name: '从第 1 课开始' }).click()
    await expect(page.locator('.st-bar-kind')).toHaveText('学新')
    await expect(page.locator('.st-bar-count')).toHaveText('1/22')
  })

  test('学前留底：不公布对错；考过一站后和自己对比', async ({ page }) => {
    test.setTimeout(60_000)
    await page.goto('/study')
    await page.getByRole('link', { name: '学之前先留个底' }).click()
    await expect(page.getByRole('button', { name: '开始猜' })).toBeVisible()
    await checkLayout(page, '留底说明')
    await shot(page, 'baseline-intro')
    await page.waitForTimeout(300)
    await page.getByRole('button', { name: '开始猜' }).click()
    const { plan } = await snapshot(page)
    // 首页示范过的句子不能拿来当「学之前」的底。
    expect(plan.exercises.map((exercise) => exercise.ja)).not.toContain('父は酒を飲まない。')
    for (const right of [true, false, false]) await solveExam(page, right)
    await expect(page.getByRole('heading', { name: '底子留好了' })).toBeVisible()
    await expect(page.locator('.st-result')).toContainText('看懂了 1 句')
    await checkLayout(page, '留底结果')
    await shot(page, 'baseline-before')
    const state = await saved(page)
    expect(state.completedSessions).toBe(0)
    await page.goto('/study')
    await expect(page.locator('.st-kept')).toContainText('3 句对了 1 句')
    const exam = { passed: true, passedAt: Date.now() + 1000, bestScore: 95, lastScore: 95, attempts: 1, lastAttemptAt: Date.now(), weakItemIds: [] }
    await seed(page, { ...state, completedSessions: 9, exams: { exam_hiragana: exam } })
    await page.getByRole('link', { name: '跟学之前的自己比一比' }).click()
    await expect(page.getByRole('heading', { name: '还是那 3 句话' })).toBeVisible()
    await checkLayout(page, '再比一次说明')
    await page.waitForTimeout(300)
    await page.getByRole('button', { name: '开始', exact: true }).click()
    for (const right of [true, true, false]) await solveExam(page, right)
    await expect(page.locator('.st-result')).toContainText('学之前看懂 1 句，现在 2 句')
    await checkLayout(page, '前后对比')
    await shot(page, 'baseline-after')
  })

  test('第 1 课通关：节奏提示、零偷跑、偷看计提示、出关错题回到队尾', async ({ page }) => {
    test.setTimeout(75_000)
    await page.goto('/study/session?mode=recommended')
    await expect(page.locator('.st-phase-note')).toContainText('一次只学一点')
    const labels = new Set<string>()
    let failed = ''
    let peeked = false
    const katakana = /[ァ-ヺ]/
    for (let at = 0; at < (await snapshot(page)).plan.exercises.length; at += 1) {
      const { plan } = await snapshot(page)
      const exercise = plan.exercises[at]
      labels.add((await page.locator('.st-bar-kind').textContent())!)
      if (exercise.kind === 'kana_intro') expect(await page.locator('.st-body').textContent()).not.toMatch(katakana)
      if (exercise.kind === 'kana_font_hunt' && !peeked) {
        peeked = true
        await expect(page.locator('.st-body')).toContainText(exercise.targetRomaji)
        await expect(page.locator('.st-peek')).toHaveCount(0)
        await page.getByRole('button', { name: '偷看字形' }).click()
        await expect(page.locator('.st-peek')).toContainText(exercise.targetChar)
        await solve(page, true, 'l1')
        expect(((await snapshot(page)).log.at(-1) as unknown as { hintUsed: boolean }).hintUsed).toBe(true)
        continue
      }
      if (exercise.kind === 'kana_word_fill') await expect(page.locator('.st-fill-foot')).toContainText(exercise.readingHint)
      if (exercise.phase === 'checkout' && !failed) {
        // 第一道出关题故意答错：题数加一，同一题排到最后。
        failed = exercise.id
        await page.locator('.st-keypad button').filter({ hasNotText: new RegExp(`^${exercise.romaji}$`) }).first().click()
        await expect(page.locator('.st-verdict')).toContainText('放到最后再来一次')
        await shot(page, 'l1-checkout-wrong')
        await expect(page.locator('.st-bar-count')).toHaveText(`${at + 1}/${plan.exercises.length + 1}`)
        await page.waitForTimeout(300)
        await primary(page).click()
        continue
      }
      if (exercise.attempt) {
        expect(exercise.id).toBe(`${failed}~1`)
        await expect(page.locator('.st-phase-note')).toHaveText('刚才这题，再来一次')
      }
      await solve(page, true, 'l1')
    }
    expect([...labels]).toEqual(['学新', '混练', '出关检验'])
    expect((await snapshot(page)).plan.exercises).toHaveLength(23)
    await expect(page.getByRole('heading', { name: '这一课学完了' })).toBeVisible()
    await expect(page.locator('.st-rest')).toHaveCount(0)
    await checkLayout(page, '第 1 课结算')
    await shot(page, 'l1-result')
    // 连着学不限量：主按钮直接进第 2 课。
    await page.getByRole('link', { name: '继续下一课' }).click()
    await expect(page.locator('.st-bar-count')).toHaveText(/^1\//)
    await page.getByRole('link', { name: '退出这一课' }).click()
    await expect(page.locator('.st-today')).toContainText('已学 1 / 19 课')
    await expect(page.locator('.st-mastery')).toContainText('今天认过5')
  })

  test('出关始终没过：放行，并排进下次热身；学满两课只提醒不拦', async ({ page }) => {
    test.setTimeout(90_000)
    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    await seed(page, { todayDate: today, todaySessionsCount: 1 })
    await page.goto('/study/session?mode=recommended')
    await expect(page.locator('.st-stage')).toBeVisible()
    let target = ''
    for (let at = 0; at < (await snapshot(page)).plan.exercises.length; at += 1) {
      const exercise = (await snapshot(page)).plan.exercises[at]
      if (exercise.phase === 'checkout' && !target) target = exercise.itemIds[0]
      await solve(page, !(exercise.phase === 'checkout' && exercise.itemIds[0] === target), 'park')
    }
    expect((await snapshot(page)).plan.exercises).toHaveLength(24)
    expect((await saved(page)).priorityWarmupIds).toEqual([target])
    await expect(page.locator('.st-parked')).toContainText('下次热身最先练')
    await expect(page.locator('.st-rest')).toContainText('想继续随时可以')
    await expect(primary(page)).toHaveText('继续下一课')
    await shot(page, 'l1-parked')
  })

  test('两步点证据：意思错、证据对，仍算没过，且当场讲清', async ({ page }) => {
    await page.goto('/study/session?mode=skeleton_group&groupNo=5&kind=skeleton_evidence')
    await expect(page.locator('.st-stage')).toBeVisible()
    const all = (await snapshot(page)).plan.exercises
    const at = all.findIndex((exercise) => exercise.meaningStep)
    for (let done = 0; done < at; done += 1) await solve(page, true, 'two')
    const exercise = all[at]
    await expect(page.locator('.st-steps [aria-current]')).toHaveText('1 判意思')
    await pickMeaning(page, exercise, false)
    await expect(page.locator('.st-steps [aria-current]')).toHaveText('2 点证据')
    await expect(page.locator('.st-meaning')).toContainText(exercise.meaningStep.options[exercise.meaningStep.correctIndex])
    await tapEvidence(page, exercise, evidenceOf(exercise))
    await expect(page.locator('.st-verdict')).toContainText('证据找对了，意思刚才看反了')
    expect((await snapshot(page)).log.at(-1)?.correct).toBe(false)
  })

  test('平假名考试没过 → 3 分钟补弱 → 再考通过，亮荣誉标并进下一站', async ({ page }) => {
    test.setTimeout(150_000)
    await seed(page, {})
    await page.locator('.st-station').first().getByRole('link', { name: '已有基础？考过跳过' }).click()
    await sitExam(page, 'exam_hiragana', (exercise, index) => exercise.examPart === 'font' && index < 4)
    await expect(page.locator('.st-score')).toContainText('还差一点')
    await expect(page.locator('.st-metrics li')).toHaveCount(3)
    await expect(page.locator('.st-metrics li').first()).toContainText('6 / 10')
    await expect(page.locator('.st-weak li')).toHaveCount(4)
    await expect(page.getByRole('link', { name: '继续下一课' })).toBeVisible()
    expect((await saved(page)).exams.exam_hiragana.passed).toBe(false)
    // 刷新不会重复交卷。
    await page.reload()
    await expect(page.locator('.st-score')).toBeVisible()
    expect((await saved(page)).exams.exam_hiragana.attempts).toBe(1)
    // 没过不拦路：首页主按钮还是下一课，补弱放在这一站里。
    await page.goto('/study')
    await expect(page.locator('.st-today .st-btn.is-primary')).toContainText('继续今天这一课')
    await checkLayout(page, '首页 考试没过')
    await shot(page, 'home-failed')
    await page.getByRole('link', { name: '3 分钟补弱' }).click()
    await expect(page.locator('.st-stage')).toBeVisible()
    const total = (await snapshot(page)).plan.exercises.length
    for (let at = 0; at < total; at += 1) await solve(page, true, 'drill')
    await expect(page.getByRole('heading', { name: '补弱做完了' })).toBeVisible()
    await expect(primary(page)).toHaveText('继续下一课')
    expect((await saved(page)).exams.exam_hiragana.drilledAt).toBeGreaterThan(0)
    await page.getByRole('link', { name: '再考一次' }).click()
    await sitExam(page, 'exam_hiragana', () => false)
    await expect(page.locator('.st-score')).toContainText('过了')
    await expect(page.locator('.st-score')).toContainText('100')
    await expect(page.locator('.st-honor')).toContainText('条件反射')
    await shot(page, 'exam-pass')
    await page.getByRole('link', { name: '进入下一站：片假名' }).click()
    await expect(page.locator('.st-bar-kind')).toHaveText('学新')
  })

  for (const [examId, name] of [['exam_kana_all', '假名总毕业考'], ['exam_skeleton', '核心骨架过关考'], ['exam_reading', '真文裸读毕业考']])
    test(`${name}：零提示走通，通过后前面的站一并算过`, async ({ page }) => {
      test.setTimeout(90_000)
      await page.goto(`/study/session?mode=exam&examId=${examId}`)
      await sitExam(page, examId, () => false)
      await expect(page.locator('.st-score')).toContainText('过了')
      await page.getByRole('link', { name: '回首页' }).click()
      const cleared = ['exam_kana_all', 'exam_skeleton', 'exam_reading'].indexOf(examId) + 2
      await expect(page.locator('.st-station.is-cleared')).toHaveCount(cleared)
      await checkLayout(page, `${name} 之后的首页`)
      // 一课没学、全靠考试跳过来，主按钮也不能通向空课。
      if (cleared === 4) await expect(page.locator('.st-today .st-btn.is-primary')).toHaveText('去读真文')
      else {
        await page.locator('.st-today .st-btn.is-primary').click()
        await expect(page.locator('.st-stage')).toBeVisible()
        await page.goto('/study')
      }
      await shot(page, `home-after-${examId}`)
    })

  test('真文毕业考没过：不泄题，特训换同类短文', async ({ page }) => {
    test.setTimeout(60_000)
    await page.goto('/study/session?mode=exam&examId=exam_reading')
    await sitExam(page, 'exam_reading', (_, index) => index < 2)
    await expect(page.locator('.st-result')).toContainText('考过的文章不公布答案')
    await page.getByRole('link', { name: '3 分钟定向补弱特训' }).click()
    await expect(page.locator('.st-genre')).toBeVisible()
    const { plan } = await snapshot(page)
    for (const exercise of plan.exercises) expect(['rd_406', 'rd_409', 'rd_410', 'rd_414', 'rd_418']).not.toContain(exercise.passageId)
  })

  test('14 天复查：首页温和入口，通过后算稳了', async ({ page }) => {
    test.setTimeout(60_000)
    const DAY = 86_400_000
    const exam = { passed: true, passedAt: Date.now() - 15 * DAY, recheckDueAt: Date.now() - DAY, bestScore: 95, lastScore: 95, attempts: 1, lastAttemptAt: Date.now() - 15 * DAY, weakItemIds: [], reflexBadge: true }
    const item = { module: 'kana', level: 'next_day', distinctDays: ['2026-01-01', '2026-01-02'], seenCount: 3, correctCount: 3, streak: 3, lastSeenAt: Date.now() }
    await seed(page, { exams: { exam_hiragana: exam }, items: { h_i: { id: 'h_i', ...item } } })
    await expect(page.locator('.st-reflex')).toBeVisible()
    await checkLayout(page, '首页 复查到期')
    await shot(page, 'home-recheck')
    await expect(page.locator('.st-today .st-btn.is-primary')).toContainText('继续今天这一课')
    await page.getByRole('link', { name: '两周到了，看看还认得多少' }).click()
    await sitExam(page, 'exam_hiragana', () => false)
    await expect(page.locator('.st-score')).toContainText('两周后还认得')
    expect((await saved(page)).items.h_i.level).toBe('solid')
  })

  test('回访首页：只展开正在学的站；其他站随时点开自选；设置收在底部', async ({ page }) => {
    await seed(page, {})
    await expect(page.locator('.st-trial')).toHaveCount(0)
    await expect(page.locator('.st-btn.is-primary')).toHaveCount(1)
    await expect(page.locator('.st-station.is-open')).toHaveCount(1)
    await expect(page.locator('.st-station.is-open .st-next')).toContainText('下一步')
    await expect(page.locator('.st-unit')).toHaveCount(0)
    await checkLayout(page, '回访首页')
    await shot(page, 'home')
    for (const [at, count] of [11, 11, 10, 7].entries()) {
      const station = page.locator('.st-station').nth(at)
      if (at > 0) await station.locator('.st-station-head').click()
      else await station.locator('.st-pick-toggle').click()
      await expect(page.locator('.st-station.is-open')).toHaveCount(1)
      await expect(station.locator('.st-unit')).toHaveCount(count)
      if (at < 2) await station.locator('.st-unit-toggle').first().click()
      await checkLayout(page, `第 ${at + 1} 站`)
      if (process.env.STUDY_SHOTS) await page.screenshot({ path: `${process.env.STUDY_SHOTS}/home-station${at + 1}.png`, fullPage: true })
    }
    await page.locator('.st-unit-main', { hasText: '外来语拼读' }).click()
    await expect(page.locator('.st-decode-word')).toBeVisible()
    await page.goBack()
    await expect(page.locator('.st-station').nth(3)).toHaveClass(/is-open/)
    await page.getByText('设置与存档').click()
    await page.getByRole('button', { name: /速刷检验版/ }).click()
    await checkLayout(page, '设置')
    if (process.env.STUDY_SHOTS) await page.screenshot({ path: `${process.env.STUDY_SHOTS}/home-settings.png`, fullPage: true })
    await page.locator('.st-today .st-btn.is-primary').click()
    await expect(page.locator('.st-stage')).toBeVisible()
    expect((await snapshot(page)).plan.exercises.map((exercise) => exercise.kind)).not.toContain('kana_intro')
  })

  test('存档：导出、坏文件不碰进度、确认后整体替换', async ({ page }) => {
    const item = { id: 'h_i', module: 'kana', level: 'seen_today', distinctDays: ['2026-12-01'], seenCount: 2, correctCount: 2, streak: 2, lastSeenAt: Date.now() }
    await seed(page, { completedSessions: 7, items: { h_i: item } })
    await page.getByText('设置与存档').click()
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '导出存档' }).click()])
    expect(download.suggestedFilename()).toMatch(/^日语只读课-进度-\d{4}-\d{2}-\d{2}\.json$/)
    const backup = await readFile((await download.path())!, 'utf8')
    expect(JSON.parse(backup).progress.completedSessions).toBe(7)
    // 换一台设备：从零开始的首页也能导入。
    await page.evaluate(() => localStorage.clear())
    await page.goto('/study')
    await expect(page.locator('.st-trial')).toBeVisible()
    await page.getByText('设置与存档').click()
    const upload = (text: string) => page.locator('input[type=file]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) })
    await upload('{"hello":1}')
    await expect(page.locator('.st-setting-message')).toHaveText('这不是本课程导出的进度备份。')
    await expect(page.locator('.st-import')).toHaveCount(0)
    await upload(backup)
    await expect(page.locator('.st-import')).toContainText('备份里：学过 7 课，认得 1 项')
    await checkLayout(page, '确认导入')
    if (process.env.STUDY_SHOTS) await page.screenshot({ path: `${process.env.STUDY_SHOTS}/home-import.png`, fullPage: true })
    await expect(page.locator('.st-trial')).toBeVisible()
    await page.getByRole('button', { name: '替换成备份' }).click()
    await expect(page.locator('.st-today')).toBeVisible()
    await expect(page.locator('.st-setting-message')).toContainText('导入好了')
    expect((await saved(page)).completedSessions).toBe(7)
  })

  test('阅读器：筛选、折叠、求助、独立读懂计入进度', async ({ page }) => {
    await page.goto('/study/reader')
    await expect(page.locator('.st-passages li')).toHaveCount(67)
    await expect(page.locator('.st-top')).toContainText('另有 5 篇真文留作毕业裸考')
    await page.goto('/study/reader?id=rd_406')
    await expect(page.locator('.st-passages li')).toHaveCount(67)
    await checkLayout(page, '真文列表')
    await shot(page, 'reader-list')
    await page.getByRole('button', { name: 'L2' }).click()
    await page.getByRole('button', { name: '日推' }).click()
    await expect(page.locator('.st-passages li')).toHaveCount(3)
    await page.goto('/study/reader?id=rd_209')
    const fold = page.locator('.st-fold').first()
    await expect(fold).toHaveAttribute('aria-expanded', 'true')
    await fold.click()
    await expect(fold).toHaveAttribute('aria-expanded', 'false')
    await checkLayout(page, '折叠后')
    await shot(page, 'reader-folded')
    await page.getByRole('button', { name: '展开全部长修饰语' }).click()
    await expect(fold).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('button', { name: '口语还原' })).toHaveCount(0)
    const evidence = await page.evaluate(async () => {
      const { contentRepo } = await import('/src/study/engine/index.ts' as string)
      return contentRepo.passageById.get('rd_209').check_evidence_span as string
    }).catch(() => null)
    test.skip(evidence === null, '只有开发服务器能直接读取引擎')
    await page.locator('.st-seg.is-tappable', { hasText: evidence! }).first().click()
    await page.getByRole('button', { name: '确认证据' }).click()
    await expect(page.locator('.st-check-result')).toContainText('独立读懂了')
    await page.getByRole('link', { name: '返回列表' }).click()
    await expect(page.locator('.st-passage-meta .is-done')).toHaveCount(1)
  })

  test('每种体裁的版式都不溢出', async ({ page }) => {
    for (const id of ['rd_304', 'rd_412', 'rd_415', 'rd_402', 'rd_419', 'rd_310']) {
      await page.goto(`/study/reader?id=${id}`)
      await page.getByRole('button', { name: '口语还原' }).click()
      await page.getByRole('button', { name: '中文译文' }).click()
      await checkLayout(page, id)
      if (process.env.STUDY_SHOTS) await page.screenshot({ path: `${process.env.STUDY_SHOTS}/genre-${id}.png`, fullPage: true })
    }
  })

  test('图鉴：四个分区与搜索', async ({ page }) => {
    await page.goto('/study/library')
    await expect(page.locator('.st-kana-tile')).toHaveCount(234)
    await checkLayout(page, '假名图鉴')
    await shot(page, 'lib-kana')
    await page.locator('.st-kana-tile').first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await checkLayout(page, '假名详情')
    await shot(page, 'lib-kana-detail')
    await page.keyboard.press('Escape')
    const search = page.getByRole('searchbox')
    await search.fill('shi')
    await expect(page.locator('.st-kana-tile').first()).toContainText('し')
    await search.fill('')
    for (const [name, selector, count] of [['易混与规则', '.st-lib-list li', 106], ['骨架', '.st-lib-list li', 102], ['词表与素材', '.st-lib-list li', 8]] as const) {
      await page.locator('.st-tabs button', { hasText: name }).click()
      await expect(page.locator(selector)).toHaveCount(count)
      await checkLayout(page, name)
      await shot(page, `lib-${name}`)
    }
    await expect(page.locator('.st-tier button')).toHaveCount(3)
    await expect(page.locator('.st-tier [aria-pressed=true]')).toContainText('必学核心')
    await expect(page.locator('[role=status]')).toHaveText('371 词')
    for (const [name, count] of [['外来语拼读', 517], ['按需拓展', 530]] as const) {
      await page.locator('.st-tier button', { hasText: name }).click()
      await expect(page.locator('[role=status]')).toHaveText(`${count} 词`)
      await expect(page.locator('.st-mastery')).toContainText('隔天还认得')
      await checkLayout(page, name)
    }
    // 搜索时跨三层一起找，并标明在哪一层。
    await page.locator('.st-tier button', { hasText: '必学核心' }).click()
    await search.fill('てれび')
    await expect(page.locator('.st-word-tier').first()).toHaveText('外来语拼读')
    await expect(page.locator('.st-word-surface').first()).toHaveText('テレビ')
  })
})

test('桌面端居中收窄，不拉成大空页', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const [name, url, box] of [['home', '/study', '.st-page'], ['session', '/study/session?mode=mixed_showcase', '.st-session'], ['reader', '/study/reader?id=rd_304', '.st-page'], ['library', '/study/library', '.st-page']]) {
    await page.goto(url)
    const rect = await page.locator(box).boundingBox()
    expect(rect!.width).toBeLessThanOrEqual(720)
    expect(Math.abs(rect!.x + rect!.width / 2 - 720)).toBeLessThan(10)
    await page.waitForTimeout(400)
    await shot(page, `desk-${name}`)
  }
})
