import { readFile } from 'node:fs/promises'

import { expect, test, type Page } from '@playwright/test'

/** 会话快照存在 sessionStorage 里，测试据此知道每题的正确答案。 */
interface Snapshot { index: number; log: { correct: boolean }[]; plan: { exercises: Record<string, any>[]; easterEgg: unknown } } // eslint-disable-line @typescript-eslint/no-explicit-any

const PROGRESS_KEY = 'happy-japanese.study.progress.v1'
const SESSION_KEY = 'happy-japanese.study.session.v4'

const snapshot = async (page: Page): Promise<Snapshot> => JSON.parse((await page.evaluate((key) => sessionStorage.getItem(key), SESSION_KEY))!)
const primary = (page: Page) => page.locator('.st-dock .st-btn.is-primary')

async function shot(page: Page, name: string) {
  if (process.env.STUDY_SHOTS) await page.screenshot({ path: `${process.env.STUDY_SHOTS}/${name}.png` })
}

const FEEL_KEY = 'happy-japanese.study.feel.v1'
/** 逐题核对版面的用例要停在答案上，先把「答对自动下一题」关掉；它自己另有用例。 */
const turnPagesByHand = (page: Page) => page.addInitScript((key) => {
  if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ autoNext: false }))
}, FEEL_KEY)

/** 直接写入一份存档再打开页面。 */
async function seed(page: Page, progress: Record<string, unknown>) {
  await page.goto('/study')
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [PROGRESS_KEY, JSON.stringify({ version: 2, items: {}, completedSessions: 1, updatedAt: Date.now(), lastSessionAt: Date.now(), ...progress })])
  await page.reload()
}
const saved = async (page: Page) => JSON.parse((await page.evaluate((key) => localStorage.getItem(key), PROGRESS_KEY))!)

/** 等页面挂载好、有尽头的入场动画放完；一直循环的（光标、星星、灯笼）不算。 */
async function settle(page: Page) {
  await expect(page.locator('.st-root main')).toBeVisible()
  await page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve))
    await Promise.allSettled(document.getAnimations().filter((item) => item.effect?.getComputedTiming().endTime !== Infinity).map((item) => item.finished))
  })
}

/** 零横向溢出；按钮和链接的热区不小于 44px（正文内嵌的可点文字除外）。 */
async function checkLayout(page: Page, where: string) {
  // 等入场动画真正结束再量，比固定等待又快又准。
  await settle(page)
  const problems = await page.evaluate(() => {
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


/** 首页不用滚动：所有内容都在底部导航上方。 */
async function checkOneScreen(page: Page) {
  await settle(page)
  const last = await page.locator('main > :last-child').boundingBox()
  const nav = await page.locator('.st-nav').boundingBox()
  expect(last!.y + last!.height).toBeLessThanOrEqual(nav!.y)
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0)
}

/** 人生第一课开头有一句「先猜」，猜完才进入正课。 */
async function passIntro(page: Page) {
  await expect(page.locator('.st-stage')).toBeVisible()
  if ((await page.locator('.st-trial').count()) === 0) return
  await page.locator('.st-trial-options button').first().click()
  await page.waitForTimeout(300)
  await primary(page).click()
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
    case 'kana_mini_read':
      await expect(primary(page)).toBeDisabled()
      await expect(primary(page)).toHaveText(/^还有 \d 个没点开$/)
      for (const line of await page.locator('.st-mini li > button:first-child').all()) await line.click()
      await checkLayout(page, `${kind} 全部点开`)
      await shot(page, `${label}-${kind}-2`)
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
  await passIntro(page)
  const { plan } = await snapshot(page)
  const kinds: string[] = []
  // 出关检验答错会再排一次，题数以最新的快照为准。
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
  test.beforeEach(async ({ page }) => {
    await turnPagesByHand(page)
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
      // 只是体验：不算上过课，也不留下任何学习记录。
      await expect(page.locator('.st-result')).toContainText('不算进学习进度')
      expect(await saved(page)).toBeNull()
      await page.getByRole('link', { name: '开始第 1 课' }).click()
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

  test('第一次来：首页一屏装下，只有一个主按钮；没有说明书和零散入口', async ({ page }) => {
    await page.goto('/study')
    await expect(page.getByRole('link', { name: '开始第 1 课' })).toBeVisible()
    await checkLayout(page, '新人首页')
    await checkOneScreen(page)
    await shot(page, 'first')
    await expect(page.locator('.st-today')).toContainText('学 5 个新字')
    await expect(page.locator('.st-trial, .st-station, .st-unit, .st-offer, .st-facts')).toHaveCount(0)
    await expect(page.locator('main')).not.toContainText(/覆盖率|\d%/)
    // 小屏手机也不用滚动。
    await page.setViewportSize({ width: 360, height: 640 })
    const [go, nav] = [await page.locator('.st-btn.is-primary').boundingBox(), await page.locator('.st-nav').boundingBox()]
    expect(go!.y + go!.height).toBeLessThan(nav!.y)
    await checkLayout(page, '新人首页 360')
  })

  test('第 1 课开头：先猜「爸爸喝酒」，再说清今天学哪 5 个、能读懂什么', async ({ page }) => {
    await page.goto('/study')
    await page.getByRole('link', { name: '开始第 1 课' }).click()
    await expect(page.locator('.st-bar-kind')).toHaveText('先猜一句')
    await expect(page.locator('.st-bar-count')).toHaveText('')
    await checkLayout(page, '第 1 课开头')
    await shot(page, 'l1-intro')
    await expect(page.locator('.st-dock')).toHaveCount(0)
    await page.locator('.st-trial').getByRole('button', { name: '爸爸喝酒。' }).click()
    await expect(page.locator('.st-trial-answer')).toContainText('其实是：爸爸不喝酒。')
    await expect(page.locator('.st-trial-ja mark')).toHaveText('ない')
    await expect(page.locator('.st-promise')).toContainText('先学这 5 个，今天就能读懂 ない、する')
    await checkLayout(page, '第 1 课开头 揭晓')
    await shot(page, 'l1-intro-answer')
    await page.waitForTimeout(300)
    await page.getByRole('button', { name: '开始学这 5 个' }).click()
    await expect(page.locator('.st-bar-kind')).toHaveText('学新')
    await expect(page.locator('.st-bar-count')).toHaveText(/^1\//)
    await expect(page.locator('.st-intro-char')).toBeVisible()
    // 答过题再刷新，不会又回到开头；退出重进也不耽误。
    await solve(page, true, 'l1')
    await page.reload()
    await expect(page.locator('.st-trial')).toHaveCount(0)
  })

  test('五十音图：顺序完整，学一个亮一个，没学的说明在第几课', async ({ page }) => {
    const item = { module: 'kana', level: 'seen_today', distinctDays: ['2026-12-01'], seenCount: 2, correctCount: 2, streak: 2, lastSeenAt: Date.now() }
    await seed(page, { items: { h_i: { id: 'h_i', ...item }, h_na: { id: 'h_na', ...item } } })
    await expect(page.locator('.st-home-map')).toContainText('亮了 2 / 46')
    await expect(page.locator('.st-map .is-lit')).toHaveText(['い', 'な'])
    await page.locator('.st-home-map').click()
    await expect(page.getByRole('heading', { name: '五十音图' })).toBeVisible()
    const base = page.getByRole('group', { name: '46 个基础字' })
    await expect(base.locator('button')).toHaveCount(46)
    expect((await base.locator('button .st-ja-serif').allTextContents()).join('')).toBe('あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん')
    await expect(base.locator('.is-lit')).toHaveCount(2)
    await checkLayout(page, '五十音图')
    await shot(page, 'kana-chart')
    if (process.env.STUDY_SHOTS) await page.screenshot({ path: `${process.env.STUDY_SHOTS}/kana-chart-full.png`, fullPage: true })
    await page.getByRole('button', { name: /^ぬ/ }).click()
    await expect(page.getByRole('dialog')).toContainText(/还没学到：平假名第 \d+ 课会教/)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: /片假名/ }).click()
    expect((await base.locator('button .st-ja-serif').allTextContents()).join('')).toBe('アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン')
    await expect(page.locator('.st-chart-tile.is-lit')).toHaveCount(0)
    await checkLayout(page, '片假名图')
    // 考试跳过平假名的人，平假名整张亮。
    await seed(page, { exams: { exam_hiragana: { passed: true, passedAt: Date.now(), bestScore: 95, lastScore: 95, attempts: 1, lastAttemptAt: Date.now(), weakItemIds: [] } } })
    await page.goto('/study/kana')
    await page.getByRole('button', { name: /平假名/ }).click()
    await expect(page.getByRole('group', { name: '46 个基础字' }).locator('.is-lit')).toHaveCount(46)
  })

  /** 记下每次震动的强弱；真机的感觉测不了，只核对该震的时候震了。 */
  const spyVibrate = (page: Page) => page.addInitScript(() => {
    const calls: unknown[] = []
    Object.assign(window, { buzzes: calls })
    navigator.vibrate = (pattern) => calls.push(pattern) > 0
  })
  const buzzes = (page: Page) => page.evaluate(() => (window as unknown as { buzzes: unknown[] }).buzzes.splice(0))

  test('手感：点按、答对、答错各不相同；考试不泄露对错；设置里能关', async ({ page }) => {
    await spyVibrate(page)
    await page.goto('/study/session?mode=kana_group&groupId=h03&kind=kana_choice')
    await expect(page.locator('.st-stage')).toBeVisible()
    expect(await buzzes(page)).toEqual([])
    const { plan } = await snapshot(page)
    await pickOption(page, plan.exercises[0], true)
    expect(await buzzes(page)).toEqual([[14, 46, 24]])
    await page.waitForTimeout(300)
    await primary(page).click()
    expect(await buzzes(page)).toEqual([8])
    await pickOption(page, plan.exercises[1], false)
    expect(await buzzes(page)).toEqual([[38, 60, 38]])

    await page.goto('/study/session?mode=exam&examId=exam_hiragana')
    await expect(page.getByRole('button', { name: '开始考试' })).toBeVisible()
    await page.waitForTimeout(300)
    await page.getByRole('button', { name: '开始考试' }).click()
    await buzzes(page)
    for (const right of [true, false]) {
      await solveExam(page, right)
      const felt = await buzzes(page)
      expect(felt.at(-1)).toBe(12)
      expect(felt.every((pattern) => typeof pattern === 'number')).toBe(true)
    }

    await page.goto('/study/settings')
    await page.getByRole('switch', { name: '震动' }).click()
    await page.getByRole('switch', { name: '音效' }).click()
    await buzzes(page)
    await page.reload()
    await expect(page.getByRole('switch', { name: '震动' })).toHaveAttribute('aria-checked', 'false')
    await page.getByRole('button', { name: /速刷检验版/ }).click()
    expect(await buzzes(page)).toEqual([])
  })

  test('点灯：新学会的当面亮一次，看过就不重放；减弱动态时直接亮好', async ({ page }) => {
    const item = { module: 'kana', level: 'seen_today', distinctDays: ['2026-12-01'], seenCount: 2, correctCount: 2, streak: 2, lastSeenAt: Date.now() }
    await seed(page, { items: { h_i: { id: 'h_i', ...item }, h_na: { id: 'h_na', ...item } } })
    await expect(page.locator('.st-map .is-fresh')).toHaveText(['い', 'な'])
    await expect(page.locator('.st-home-map')).toContainText('亮了 2 / 46')
    await page.reload()
    await expect(page.locator('.st-map .is-lit')).toHaveCount(2)
    await expect(page.locator('.st-map .is-fresh')).toHaveCount(0)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.evaluate(() => localStorage.removeItem('happy-japanese.study.lamps-seen.v1'))
    await page.reload()
    await expect(page.locator('.st-home-map')).toContainText('亮了 2 / 46')
    await page.waitForTimeout(100)
    expect(await page.evaluate(() => document.getAnimations().filter((animation) => animation.playState === 'running').length)).toBe(0)
  })

  test('第二天：先复习再学新；积压太多时当天只巩固', async ({ page }) => {
    test.setTimeout(75_000)
    const yesterday = Date.now() - 86_400_000
    const met = (id: string, module = 'kana') => [id, { id, module, level: 'seen_today', distinctDays: ['2026-12-01'], seenCount: 3, correctCount: 3, streak: 3, lastSeenAt: yesterday, nextDueAt: Date.now() - 1000, hardEvidencePassed: true }]
    await seed(page, { lastSessionAt: yesterday, items: Object.fromEntries(['h_i', 'h_na', 'h_ru', 'h_su', 'h_shi'].map((id) => met(id))) })
    await expect(page.locator('.st-today')).toContainText('先复习，再学')
    await checkOneScreen(page)
    await shot(page, 'home-day2')
    await page.locator('.st-today .st-btn.is-primary').click()
    await expect(page.locator('.st-bar-kind')).toHaveText('复习')
    await expect(page.locator('.st-phase-note')).toHaveText('先把快忘的捡回来')
    const { plan } = await snapshot(page)
    expect(plan.exercises[0].kind).toBe('kana_word_read')
    // 一题考了几个字；答错只怪读错的那一个。
    await solve(page, false, 'day2')
    const items = (await saved(page)).items
    expect(plan.exercises[0].itemIds.filter((id: string) => items[id].streak === 0)).toHaveLength(1)

    // 句子要等假名学完才复习，所以这里先算考过假名。
    await seed(page, { lastSessionAt: yesterday, exams: { exam_kana_all: { passed: true, passedAt: yesterday, bestScore: 95, lastScore: 95, attempts: 1, lastAttemptAt: yesterday, weakItemIds: [] } }, items: Object.fromEntries(Array.from({ length: 40 }, (_, at) => met(`sk_${String(at + 1).padStart(3, '0')}`, 'skeleton'))) })
    await expect(page.locator('.st-today')).toContainText('巩固课')
    await expect(page.locator('.st-today')).toContainText('复习加读句子，不学新的')
    await checkOneScreen(page)
    await shot(page, 'home-consolidation')
    await page.locator('.st-today .st-btn.is-primary').click()
    await expect(page.locator('.st-phase-note')).toHaveText('今天不学新的，把学过的认牢')
    expect((await snapshot(page)).plan.exercises.every((exercise) => ['warmup', 'read'].includes(exercise.phase))).toBe(true)
  })

  test('假名没学完：第二天开头只复习学过的假名，挑着学过的句子和词先不出现', async ({ page }) => {
    const yesterday = Date.now() - 86_400_000
    const item = (id: string, module: string, seenCount = 4) => [id, { id, module, level: 'seen_today', distinctDays: ['2026-12-01'], seenCount, correctCount: 3, streak: 3, lastSeenAt: yesterday, nextDueAt: Date.now() - 1000 }]
    const extra = [...['sk_001', 'sk_002', 'sk_021'].map((id) => item(id, 'skeleton')), ...['rd_101', 'rd_308'].map((id) => item(id, 'reading'))]
    // た、シ 只在旧版的「3 分钟体验」里碰过，没教过。
    const stray = ['h_ta', 'k_shi'].map((id) => item(id, 'kana', 3))
    await seed(page, { lastSessionAt: yesterday, priorityWarmupIds: ['sk_001'], items: Object.fromEntries([...['h_i', 'h_na', 'h_ru', 'h_su', 'h_shi'].map((id) => item(id, 'kana')), ...extra, ...stray]) })
    await page.locator('.st-today .st-btn.is-primary').click()
    await expect(page.locator('.st-bar-kind')).toHaveText('复习')
    await settle(page)
    await shot(page, 'day2-kana-only')
    const { plan } = await snapshot(page)
    expect(plan.exercises.every((exercise) => exercise.module === 'kana')).toBe(true)
    const warmup = plan.exercises.filter((exercise) => exercise.phase === 'warmup')
    expect(warmup.length).toBeGreaterThan(0)
    expect(warmup.flatMap((exercise) => exercise.itemIds).every((id: string) => ['h_i', 'h_na', 'h_ru', 'h_su', 'h_shi'].includes(id))).toBe(true)
    // 记录都还在。
    expect(Object.keys((await saved(page)).items)).toEqual(expect.arrayContaining(['sk_001', 'rd_101']))
  })

  test('合并后的拗音课：首页排得下 10 个新字，一个拗音不拆成两截', async ({ page }) => {
    await page.goto('/study')
    const learned = await page.evaluate(async () => {
      const { curriculumOf } = await import('/src/study/engine/index.ts' as string)
      const lessons = curriculumOf() as { id: string; itemIds: string[] }[]
      return lessons.slice(0, lessons.findIndex((lesson) => lesson.id === 'h11_variant1')).flatMap((lesson) => lesson.itemIds)
    }).catch(() => null)
    test.skip(learned === null, '只有开发服务器能直接读取引擎')
    await seed(page, { items: Object.fromEntries(learned!.map((id) => [id, { id, module: 'kana', level: 'next_day', distinctDays: ['2026-12-01', '2026-12-02'], seenCount: 5, correctCount: 4, streak: 3, lastSeenAt: Date.now(), nextDueAt: Date.now() + 86_400_000 * 3 }])) })
    await expect(page.locator('.st-new li')).toHaveCount(10)
    for (const [width, height] of [[390, 844], [360, 640]]) {
      await page.setViewportSize({ width, height })
      await checkOneScreen(page)
      const heights = await page.locator('.st-new li').evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height / parseFloat(getComputedStyle(item).fontSize)))
      expect(Math.max(...heights), `${width} 拗音折行了`).toBeLessThan(1.8)
    }
  })

  test('平时答错：说了隔几题再考就真的会来；体验不重考，也不空口答应', async ({ page }) => {
    await page.goto('/study/session?mode=recommended')
    await passIntro(page)
    let at = 0
    while ((await snapshot(page)).plan.exercises[at].kind !== 'kana_choice') { await solve(page, true, 'retry'); at += 1 }
    const wrong = (await snapshot(page)).plan.exercises[at]
    await pickOption(page, wrong, false)
    await expect(page.locator('.st-verdict')).toContainText('隔几题再考你一次')
    await settle(page)
    await shot(page, 'retry-wrong')
    await page.waitForTimeout(300)
    await primary(page).click()
    for (let step = 1; step <= 3; step += 1) await solve(page, true, 'retry')
    await expect(page.locator('.st-phase-note')).toHaveText('刚才这题，再来一次')
    await expect(page.locator('.st-big-kana')).toContainText(wrong.char)
    await settle(page)
    await shot(page, 'retry-again')
    await solve(page, true, 'retry')

    await page.goto('/study/session?mode=mixed_showcase')
    await expect(page.locator('.st-stage')).toBeVisible()
    await solve(page, true, 'retry')
    await pickOption(page, (await snapshot(page)).plan.exercises[1], false)
    await expect(page.locator('.st-verdict')).toContainText('记一下正确答案')
    expect((await snapshot(page)).plan.exercises).toHaveLength(10)
  })

  test('新字卡：第 1 课每张卡的例词都完整露在底栏上方，罗马音不折行', async ({ page }) => {
    await page.goto('/study/session?mode=recommended')
    await passIntro(page)
    let full = 0
    for (let at = 0; ; at += 1) {
      const { plan } = await snapshot(page)
      if (plan.exercises[at].phase !== 'learn') break
      if (plan.exercises[at].kind === 'kana_intro') {
        // 844 是全屏高度，700 是浏览器地址栏占掉一截之后。
        for (const height of [844, 700]) {
          await page.setViewportSize({ width: 390, height })
          await settle(page)
          const box = await page.evaluate(() => {
            const last = document.querySelector('.st-samples li:last-child')?.getBoundingClientRect().bottom ?? 0
            const romaji = document.querySelector('.st-intro-romaji')!
            return { last, dock: document.querySelector('.st-dock')!.getBoundingClientRect().top, lines: romaji.clientHeight / parseFloat(getComputedStyle(romaji).lineHeight) }
          })
          expect(box.last, `${plan.exercises[at].char} ${height}`).toBeLessThanOrEqual(box.dock)
          expect(box.lines).toBeLessThan(1.5)
        }
        await page.setViewportSize({ width: 390, height: 844 })
        await settle(page)
        if (await page.locator('.st-samples li').count() === 3) { full += 1; await shot(page, `intro-${plan.exercises[at].char}`) }
      }
      await solve(page, true, 'intro')
    }
    expect(full).toBeGreaterThan(0)
  })

  test('真文页：scrollTo 会返回 Promise 的浏览器里，离开也不白屏', async ({ page }) => {
    await page.addInitScript(() => {
      const scroll = window.scrollTo.bind(window) as (...args: unknown[]) => void
      Object.assign(window, { scrollTo: (...args: unknown[]) => { scroll(...args); return Promise.resolve() } })
    })
    await page.goto('/study/reader?id=rd_111')
    await expect(page.locator('.st-reader')).toBeVisible()
    await page.locator('.st-nav').getByRole('link', { name: '图鉴' }).click()
    await expect(page.locator('.st-reader')).toHaveCount(0)
    await expect(page.locator('.st-page')).toBeVisible()
    await settle(page)
    await shot(page, 'reader-to-library')
    await page.goBack()
    await expect(page.locator('.st-reader')).toBeVisible()
    await page.getByRole('link', { name: '返回列表' }).click()
    await expect(page.locator('.st-passages li')).toHaveCount(67)
  })

  test('触屏：选项没有悬停样式残留', async ({ page }) => {
    await page.goto('/study/session?mode=recommended')
    await expect(page.locator('.st-stage')).toBeVisible()
    const rules = await page.evaluate(() => {
      const found: string[] = []
      const walk = (list: CSSRuleList, media: string) => {
        for (const rule of list) {
          if (rule instanceof CSSStyleRule && rule.selectorText.includes(':hover') && rule.selectorText.includes('.st-')) found.push(media)
          if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules, rule instanceof CSSMediaRule ? rule.conditionText : media)
        }
      }
      for (const sheet of document.styleSheets) walk(sheet.cssRules, '')
      return found
    })
    expect(rules.length).toBeGreaterThan(0)
    expect(rules.every((media) => media.includes('hover: hover') && media.includes('pointer: fine'))).toBe(true)
  })

  test('学前留底：不公布对错；考过一站后和自己对比', async ({ page }) => {
    test.setTimeout(60_000)
    await page.goto('/study/courses')
    await page.getByRole('link', { name: '学之前先留个底' }).click()
    await expect(page.getByRole('button', { name: '开始猜' })).toBeVisible()
    await checkLayout(page, '留底说明')
    await shot(page, 'baseline-intro')
    await page.waitForTimeout(300)
    await page.getByRole('button', { name: '开始猜' }).click()
    const { plan } = await snapshot(page)
    // 第 1 课开头示范的句子不能拿来当「学之前」的底。
    expect(plan.exercises.map((exercise) => exercise.ja)).not.toContain('父は酒を飲まない。')
    for (const right of [true, false, false]) await solveExam(page, right)
    await expect(page.getByRole('heading', { name: '底子留好了' })).toBeVisible()
    await expect(page.locator('.st-result')).toContainText('看懂了 1 句')
    await checkLayout(page, '留底结果')
    await shot(page, 'baseline-before')
    const state = await saved(page)
    expect(state.completedSessions).toBe(0)
    await page.goto('/study/courses')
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

  test('第 1 课通关：节奏提示、零偷跑、偷看计提示、出关错题再来一次、课末读真句子', async ({ page }) => {
    test.setTimeout(75_000)
    await page.goto('/study/session?mode=recommended')
    await passIntro(page)
    await expect(page.locator('.st-phase-note')).toContainText('一次只学一点')
    const size = (await snapshot(page)).plan.exercises.length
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
        // 第一道出关题故意答错：题数加一，同一题排到出关检验的末尾。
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
      if (exercise.kind === 'kana_mini_read') await expect(page.locator('.st-mini')).toContainText(/ない.*する/s)
      await solve(page, true, 'l1')
    }
    expect([...labels]).toEqual(['学新', '混练', '出关检验', '当天用上'])
    expect((await snapshot(page)).plan.exercises).toHaveLength(size + 1)
    await expect(page.locator('.st-result')).toContainText('平假名亮了 5 / 46')
    await expect(page.getByRole('heading', { name: '这一课学完了' })).toBeVisible()
    await expect(page.locator('.st-rest')).toHaveCount(0)
    await checkLayout(page, '第 1 课结算')
    await shot(page, 'l1-result')
    // 连着学不限量：主按钮直接进第 2 课。
    await page.getByRole('link', { name: '继续下一课' }).click()
    await expect(page.locator('.st-bar-count')).toHaveText(/^1\//)
    await page.getByRole('link', { name: '退出这一课' }).click()
    await expect(page.locator('.st-today')).toContainText('平假名 · 第 2 课')
    await expect(page.locator('.st-home-map')).toContainText('亮了 5 / 46')
    await page.getByRole('link', { name: '全部课程' }).click()
    await expect(page.locator('.st-mastery')).toContainText('今天认过5')
  })

  test('出关始终没过：放行，并排进下次复习；学满两课只提醒不拦', async ({ page }) => {
    test.setTimeout(90_000)
    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    await seed(page, { todayDate: today, todaySessionsCount: 1 })
    await page.goto('/study/session?mode=recommended')
    await expect(page.locator('.st-stage')).toBeVisible()
    const size = (await snapshot(page)).plan.exercises.length
    let target = ''
    for (let at = 0; at < (await snapshot(page)).plan.exercises.length; at += 1) {
      const exercise = (await snapshot(page)).plan.exercises[at]
      if (exercise.phase === 'checkout' && !target) target = exercise.itemIds[0]
      await solve(page, !(exercise.phase === 'checkout' && exercise.itemIds[0] === target), 'park')
    }
    expect((await snapshot(page)).plan.exercises).toHaveLength(size + 2)
    expect((await saved(page)).priorityWarmupIds).toEqual([target])
    await expect(page.locator('.st-parked')).toContainText('下次复习最先练')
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
    await page.goto('/study/courses')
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
    // 没过不拦路：首页主按钮还是下一课，补弱放在全部课程的这一站里。
    await page.goto('/study')
    await expect(page.locator('.st-today .st-btn.is-primary')).toContainText('开始今天这一课')
    await page.getByRole('link', { name: '全部课程' }).click()
    await checkLayout(page, '全部课程 考试没过')
    await shot(page, 'courses-failed')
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
    // 一行字，不顶到边，也不再砸下来。
    const honor = (await page.locator('.st-honor').boundingBox())!
    expect(honor.height).toBeLessThan(45)
    expect(await page.locator('.st-honor').evaluate((node) => [node.scrollWidth <= node.clientWidth, getComputedStyle(node).animationName])).toEqual([true, 'st-fade'])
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
      await page.getByRole('link', { name: '全部课程' }).click()
      await expect(page.locator('.st-station.is-cleared')).toHaveCount(cleared)
      await page.getByRole('link', { name: '回首页' }).click()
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
    await checkLayout(page, '首页 复查到期')
    await checkOneScreen(page)
    await shot(page, 'home-recheck')
    await expect(page.locator('.st-today .st-btn.is-primary')).toContainText('开始今天这一课')
    await page.getByRole('link', { name: '两周到了，看看还认得多少' }).click()
    await sitExam(page, 'exam_hiragana', () => false)
    await expect(page.locator('.st-score')).toContainText('两周后还认得')
    expect((await saved(page)).items.h_i.level).toBe('solid')
  })

  test('回访首页一屏；全部课程里挑课、考试、看掌握情况；出题方式在设置里', async ({ page }) => {
    await seed(page, {})
    await expect(page.locator('.st-btn.is-primary')).toHaveCount(1)
    // 首页上能点的：设置、主按钮、五十音图、全部课程。
    await expect(page.locator('main a, main button')).toHaveCount(4)
    await checkLayout(page, '回访首页')
    await checkOneScreen(page)
    await shot(page, 'home')
    await page.getByRole('link', { name: '全部课程' }).click()
    await expect(page.locator('.st-station.is-open')).toHaveCount(1)
    await expect(page.locator('.st-station.is-open .st-next')).toContainText('下一步')
    await expect(page.locator('.st-unit')).toHaveCount(0)
    for (const [at, count] of [11, 11, 10, 7].entries()) {
      const station = page.locator('.st-station').nth(at)
      if (at > 0) await station.locator('.st-station-head').click()
      else await station.locator('.st-pick-toggle').click()
      await expect(page.locator('.st-station.is-open')).toHaveCount(1)
      await expect(station.locator('.st-unit')).toHaveCount(count)
      if (at < 2) await station.locator('.st-unit-toggle').first().click()
      await checkLayout(page, `第 ${at + 1} 站`)
      if (process.env.STUDY_SHOTS) await page.screenshot({ path: `${process.env.STUDY_SHOTS}/courses-station${at + 1}.png`, fullPage: true })
    }
    await page.locator('.st-unit-main', { hasText: '外来语拼读' }).click()
    await expect(page.locator('.st-decode-word')).toBeVisible()
    await page.goBack()
    await expect(page.locator('.st-station').nth(3)).toHaveClass(/is-open/)
    await page.getByRole('link', { name: '回首页' }).click()
    await page.getByRole('link', { name: '设置' }).click()
    await page.getByRole('button', { name: /速刷检验版/ }).click()
    await checkLayout(page, '设置')
    await shot(page, 'settings')
    await page.getByRole('link', { name: '回首页' }).click()
    await page.locator('.st-today .st-btn.is-primary').click()
    await expect(page.locator('.st-stage')).toBeVisible()
    expect((await snapshot(page)).plan.exercises.map((exercise) => exercise.kind)).not.toContain('kana_intro')
  })

  test('存档：导出、坏文件不碰进度、确认后整体替换', async ({ page }) => {
    const item = { id: 'h_i', module: 'kana', level: 'seen_today', distinctDays: ['2026-12-01'], seenCount: 2, correctCount: 2, streak: 2, lastSeenAt: Date.now() }
    await seed(page, { completedSessions: 7, items: { h_i: item } })
    await page.goto('/study/settings')
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '导出存档' }).click()])
    expect(download.suggestedFilename()).toMatch(/^日语只读课-进度-\d{4}-\d{2}-\d{2}\.json$/)
    const backup = await readFile((await download.path())!, 'utf8')
    expect(JSON.parse(backup).progress.completedSessions).toBe(7)
    // 换一台设备：从零开始也能导入。
    await page.evaluate(() => localStorage.clear())
    await page.goto('/study/settings')
    const upload = (text: string) => page.locator('input[type=file]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) })
    await upload('{"hello":1}')
    await expect(page.locator('.st-setting-message')).toHaveText('这不是本课程导出的进度备份。')
    await expect(page.locator('.st-import')).toHaveCount(0)
    await upload(backup)
    await expect(page.locator('.st-import')).toContainText('备份里：学过 7 课，认得 1 项')
    await checkLayout(page, '确认导入')
    if (process.env.STUDY_SHOTS) await page.screenshot({ path: `${process.env.STUDY_SHOTS}/home-import.png`, fullPage: true })
    await page.getByRole('button', { name: '替换成备份' }).click()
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

/** 内容最低到屏幕（或底部导航）高度的几成，中间最大的一块空白占几成，按钮落在哪。只看当前屏。 */
const fillOf = (page: Page) => page.evaluate(() => {
  const nav = document.querySelector('.st-nav')
  const floor = nav ? nav.getBoundingClientRect().top : window.innerHeight
  const bands: [number, number][] = []
  for (const node of document.querySelectorAll('main *')) {
    const style = getComputedStyle(node)
    const seen = node.tagName === 'svg' || (style.borderTopWidth !== '0px' && style.borderBottomWidth !== '0px') || [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim())
    const box = node.getBoundingClientRect()
    if (seen && box.height > 0 && !node.closest('.st-sr') && box.top < floor) bands.push([box.top, Math.min(box.bottom, floor)])
  }
  let at = 0
  let gap = 0
  for (const [top, bottom] of bands.sort((a, b) => a[0] - b[0])) { gap = Math.max(gap, top - at); at = Math.max(at, bottom) }
  const actions = [...document.querySelectorAll('.st-choice, .st-keypad button, .st-sign:is(button), .st-dock .st-btn')].map((node) => node.getBoundingClientRect())
  return { bottom: at / floor, gap: gap / floor, lowest: Math.max(...actions.map((box) => box.bottom)) / window.innerHeight, middle: actions.reduce((sum, box) => sum + (box.top + box.bottom) / 2, 0) / actions.length / window.innerHeight }
})
const PHONES = [[390, 844], [430, 932]] as const

test('长屏手机：每种题都用满整屏，按钮在拇指够得着的下半屏；小屏不截断', async ({ page }) => {
  test.setTimeout(90_000)
  await turnPagesByHand(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/study/session?mode=mixed_showcase')
  await expect(page.locator('.st-stage')).toBeVisible()
  for (let at = 0; at < 10; at += 1) {
    const { kind } = (await snapshot(page)).plan.exercises[at]
    for (const [width, height] of PHONES) {
      await page.setViewportSize({ width, height })
      await settle(page)
      const fill = await fillOf(page)
      expect(fill.bottom, `${kind} ${height} 填到底`).toBeGreaterThan(0.9)
      expect(fill.gap, `${kind} ${height} 最大空白`).toBeLessThan(0.4)
      expect(fill.middle, `${kind} ${height} 按钮位置`).toBeGreaterThan(0.6)
    }
    await page.setViewportSize({ width: 360, height: 640 })
    await checkLayout(page, `${kind} 360`)
    expect((await fillOf(page)).lowest, `${kind} 360 按钮都看得见`).toBeLessThanOrEqual(1)
    await page.setViewportSize({ width: 390, height: 844 })
    await solve(page, true, 'fill')
  }
  for (const [width, height] of PHONES) {
    await page.setViewportSize({ width, height })
    await settle(page)
    expect((await fillOf(page)).gap, `结算 ${height}`).toBeLessThan(0.4)
  }
})

test('长屏手机：各主要页面填到底部', async ({ page }) => {
  test.setTimeout(90_000)
  for (const url of ['/study', '/study/kana', '/study/reader', '/study/reader?id=rd_101', '/study/courses', '/study/library', '/study/settings', '/study/session?mode=exam&examId=exam_reading']) {
    await page.goto(url)
    for (const [width, height] of PHONES) {
      await page.setViewportSize({ width, height })
      await settle(page)
      const fill = await fillOf(page)
      expect(fill.bottom, `${url} ${height} 填到底`).toBeGreaterThan(0.85)
      expect(fill.gap, `${url} ${height} 最大空白`).toBeLessThan(0.3)
    }
  }
})

test('不认识 dvh 的手机浏览器：页面照样撑满，不缩成上半屏', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route(/study.*\.css/, async (route) => {
    const response = await route.fetch()
    // 老浏览器的做法：@supports 不成立；值里直接写了 dvh 的声明整条作废。
    const body = (await response.text()).replace(/@supports \(height: ?1dvh\)/g, '@supports (height: 1nope)').replace(/(\d)dvh/g, '$1nope')
    await route.fulfill({ response, body })
  })
  for (const url of ['/study', '/study/session?mode=kana_group&groupId=h03&kind=kana_choice']) {
    await page.goto(url)
    await settle(page)
    const box = await page.locator('main').boundingBox()
    expect(box!.y + box!.height, url).toBeGreaterThan(844 - 70)
  }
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

test.describe('手感：自动下一题与过场', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const CHOICE = '/study/session?mode=kana_group&groupId=h03&kind=kana_choice'
  let errors: string[]
  test.beforeEach(({ page }) => {
    errors = []
    page.on('pageerror', (error) => errors.push(error.message))
  })
  test.afterEach(() => expect(errors).toEqual([]))

  const open = async (page: Page, url: string) => {
    await page.goto(url)
    await expect(page.locator('.st-stage')).toBeVisible()
    await settle(page)
  }
  /** 真正翻到第几题。快照会提前记成下一题，不能用来判断。 */
  const expectAt = (page: Page, no: number) => expect(page.locator('.st-bar-count')).toHaveText(new RegExp(`^${no}/`))
  /** 在页面里点，并量出从答完到换题过了多久。 */
  const timeToNext = (page: Page, option: number) => page.evaluate((index) => new Promise<number>((resolve) => {
    const count = document.querySelector('.st-bar-count')!
    const from = count.textContent
    const start = performance.now()
    new MutationObserver(() => { if (count.textContent !== from) resolve(performance.now() - start) }).observe(count, { characterData: true, childList: true, subtree: true })
    document.querySelectorAll<HTMLElement>('.st-choice')[index].click()
  }), option)
  const rightOf = async (page: Page) => {
    const { index, plan } = await snapshot(page)
    const exercise = plan.exercises[index]
    return exercise.options.findIndex((option: { id: string }) => option.id === exercise.answerId) as number
  }

  test('答对自动翻页：单字约 0.8 秒，单词约 1.8 秒', async ({ page }) => {
    for (const [url, ms] of [[CHOICE, 800], ['/study/session?mode=vocab_batch&category=kana_written_kanji&kind=vocab_hiragana_recall', 1800]] as const) {
      await open(page, url)
      const took = await timeToNext(page, await rightOf(page))
      expect(took, url).toBeGreaterThan(ms - 20)
      expect(took, url).toBeLessThan(ms + 700)
    }
  })

  test('答错不翻、点喇叭停住；设置里能关，关了记得住', async ({ page }) => {
    await open(page, CHOICE)
    await pickOption(page, (await snapshot(page)).plan.exercises[0], false)
    await page.waitForTimeout(1500)
    await expect(page.locator('.st-verdict')).toBeVisible()
    await primary(page).click()
    await expect(page.locator('.st-verdict')).toHaveCount(0)
    // 点喇叭：停住，直到自己点继续。
    await page.evaluate((index) => new Promise<void>((resolve) => {
      document.querySelectorAll<HTMLElement>('.st-choice')[index].click()
      setTimeout(() => { document.querySelector<HTMLElement>('.st-big-kana .st-icon-btn')!.click(); resolve() }, 100)
    }), await rightOf(page))
    await page.waitForTimeout(1500)
    await expect(page.locator('.st-verdict')).toBeVisible()
    await primary(page).click()
    await expectAt(page, 3)

    await page.goto('/study/settings')
    const toggle = page.getByRole('switch', { name: '答对自动下一题' })
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await toggle.click()
    await checkLayout(page, '设置 自动下一题')
    await page.reload()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await open(page, CHOICE)
    await pickOption(page, (await snapshot(page)).plan.exercises[0], true)
    await page.waitForTimeout(1500)
    await expect(page.locator('.st-verdict')).toBeVisible()
  })

  test('自动翻页的瞬间误触不算作答', async ({ page }) => {
    await open(page, CHOICE)
    await page.evaluate((index) => new Promise<void>((resolve) => {
      const count = document.querySelector('.st-bar-count')!
      new MutationObserver(() => { document.querySelector<HTMLElement>('.st-choice')!.click(); resolve() }).observe(count, { characterData: true, childList: true, subtree: true })
      document.querySelectorAll<HTMLElement>('.st-choice')[index].click()
    }), await rightOf(page))
    await page.waitForTimeout(300)
    expect((await snapshot(page)).log).toHaveLength(1)
    await pickOption(page, (await snapshot(page)).plan.exercises[1], false)
    await expect(page.locator('.st-verdict')).toBeVisible()
  })

  test('连对只在 3、5、10 出现，进度条不被挤动', async ({ page }) => {
    test.setTimeout(60_000)
    await turnPagesByHand(page)
    await open(page, '/study/session?mode=mixed_showcase')
    await page.goto(CHOICE)
    await expect(page.locator('.st-stage')).toBeVisible()
    const total = (await snapshot(page)).plan.exercises.length
    const width = (await page.locator('.st-bar-track').boundingBox())!.width
    for (let done = 1; done <= Math.min(total, 10); done += 1) {
      await page.locator('.st-choice').nth(await rightOf(page)).click()
      await expect(page.locator('.st-verdict')).toBeVisible()
      if ([3, 5, 10].includes(done)) {
        await expect(page.locator('.st-combo')).toHaveText(`连对 ${done}`)
        expect((await page.locator('.st-bar-track').boundingBox())!.width).toBeCloseTo(width, 0)
      } else await expect(page.locator('.st-combo')).toHaveCount(0)
      await page.waitForTimeout(300)
      await primary(page).click()
      await expect(page.locator('.st-combo')).toHaveCount(0)
    }
  })

  /** 点下去的同一刻把动画停在第 0 毫秒和最后一刻，量每块内容离原位多远。 */
  const measureLift = (page: Page, selector: string, index: number) => page.evaluate(async ([selector, index]) => {
    const tops = () => [...document.querySelectorAll('.st-choice, .st-body > .st-paper')].map((node) => node.getBoundingClientRect())
    const before = tops()
    const oldDock = document.querySelector<HTMLElement>('.st-dock')?.offsetHeight ?? 0
    document.querySelectorAll<HTMLElement>(selector as string)[index as number].click()
    for (let wait = 0; wait < 10 && !document.querySelector('.st-dock'); wait += 1) await Promise.resolve()
    const moves = document.getAnimations().filter((item) => !(item instanceof CSSAnimation) && !(item instanceof CSSTransition))
    const seek = (ms: number) => moves.forEach((item) => { item.pause(); item.currentTime = ms })
    const dock = document.querySelector<HTMLElement>('.st-dock')!
    seek(0)
    const start = tops()
    const reveal = document.querySelector('.st-reveal')?.getBoundingClientRect().top ?? Infinity
    const overlap = Math.max(0, Math.max(...start.map((box) => box.bottom)) - reveal)
    const visible = window.innerHeight - dock.getBoundingClientRect().top
    seek(239.99)
    const end = tops()
    moves.forEach((item) => item.finish())
    const rest = tops()
    const far = (a: DOMRect[], b: DOMRect[], key: 'top' | 'height') => Math.max(0, ...a.slice(0, b.length).map((box, at) => Math.abs(box[key] - b[at][key])))
    return { overlap, moves: moves.length, durations: [...new Set(moves.map((item) => item.effect!.getTiming().duration))], easings: [...new Set(moves.map((item) => item.effect!.getTiming().easing))], startOff: far(before, start, 'top'), startHeight: far(before, start, 'height'), endOff: far(end, rest, 'top'), dockGap: Math.abs(visible - oldDock) }
  }, [selector, index] as const)

  test('底栏升起时内容不跳：从原位出发、同一条曲线推到新位置', async ({ page }) => {
    test.setTimeout(60_000)
    await turnPagesByHand(page)
    for (const url of [CHOICE, '/study/session?mode=kana_group&groupId=h03&kind=kana_confusable_duel', '/study/session?mode=kana_group&groupId=h03&kind=kana_word_fill', '/study/session?mode=vocab_batch&tier=katakana_skill', '/study/session?mode=vocab_batch&category=kanji_false_friend', '/study/session?mode=skeleton_group&groupNo=5&kind=skeleton_trap_judge']) {
      await open(page, url)
      const lift = await measureLift(page, '.st-choice', await rightOf(page))
      expect(lift.moves, url).toBeGreaterThan(1)
      expect(lift.durations, url).toEqual([240])
      expect(lift.easings, url).toHaveLength(1)
      expect(lift.startOff, `${url} 起点`).toBeLessThan(1.5)
      expect(lift.startHeight, `${url} 起点高度`).toBeLessThan(1.5)
      expect(lift.overlap, `${url} 揭晓卡不压住选项`).toBeLessThan(1.5)
      expect(lift.endOff, `${url} 终点`).toBeLessThan(1.5)
      expect(lift.dockGap, `${url} 底栏从屏幕外升起`).toBeLessThan(1.5)
    }
  })

  test('减弱动态：答完、换页、开关弹层都直接是最终画面，自动翻页照常', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, CHOICE)
    const moving = await page.evaluate(async (index) => {
      document.querySelectorAll<HTMLElement>('.st-choice')[index].click()
      await new Promise((resolve) => setTimeout(resolve, 60))
      return [document.querySelectorAll('.st-dock').length, document.getAnimations().filter((item) => item.playState === 'running').length]
    }, await rightOf(page))
    expect(moving).toEqual([1, 0])
    await expectAt(page, 2)
    await page.goto('/study/kana')
    await page.getByRole('button', { name: /^あ/ }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('button', { name: '关闭' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('考试：答完没有任何过场，也不出现连对', async ({ page }) => {
    await open(page, '/study/session?mode=exam&examId=exam_hiragana')
    await page.waitForTimeout(300)
    await page.getByRole('button', { name: '开始考试' }).click()
    for (let done = 0; done < 4; done += 1) {
      const names = await page.evaluate(async (index) => {
        document.querySelectorAll<HTMLElement>('.st-choice')[index].click()
        await new Promise((resolve) => setTimeout(resolve, 30))
        return document.getAnimations().filter((item) => !(item instanceof CSSTransition) && item.playState === 'running').length
      }, await rightOf(page))
      expect(names).toBe(0)
      await expect(page.locator('.st-combo, .st-verdict')).toHaveCount(0)
      await expectAt(page, done + 2)
    }
  })

  test('46 个字一起亮：数字直接跳，落定才显现一次', async ({ page }) => {
    await seed(page, { exams: { exam_hiragana: { passed: true, passedAt: Date.now(), bestScore: 95, lastScore: 95, attempts: 1, lastAttemptAt: Date.now(), weakItemIds: [] }, exam_kana_all: { passed: true, passedAt: Date.now(), bestScore: 95, lastScore: 95, attempts: 1, lastAttemptAt: Date.now(), weakItemIds: [] } } })
    await page.evaluate(() => localStorage.removeItem('happy-japanese.study.lamps-seen.v1'))
    await page.reload()
    const number = page.locator('.st-count b')
    await expect(number).toBeVisible()
    const seen = await number.evaluate((node) => new Promise<{ shown: number; opacity: string; settled: boolean; same: boolean }[]>((resolve) => {
      const log: { shown: number; opacity: string; settled: boolean; same: boolean }[] = []
      const look = () => {
        const now = document.querySelector('.st-count b')!
        log.push({ shown: Number(now.textContent), opacity: getComputedStyle(now).opacity, settled: now.classList.contains('is-settled'), same: now === node })
        if (log.at(-1)!.settled) resolve(log)
        else requestAnimationFrame(look)
      }
      look()
    }))
    const counting = seen.filter((item) => !item.settled)
    expect(counting.length).toBeGreaterThan(3)
    expect(counting.every((item) => item.opacity === '1' && item.same)).toBe(true)
    expect(seen.at(-1)!.shown).toBe(46)
    await expect(number).toHaveCSS('animation-name', 'st-settle')
  })

  test('字卡弹层：往下拖着关，拖一点点会弹回去；点叉也是滑下去', async ({ page }) => {
    await page.goto('/study/kana')
    const dialog = page.getByRole('dialog')
    const touch = await page.context().newCDPSession(page)
    const drag = async (distance: number) => {
      const box = (await dialog.boundingBox())!
      const [x, y] = [box.x + 120, box.y + 30]
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      for (let step = 1; step <= 6; step += 1) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (distance * step) / 6 }] })
      expect((await dialog.boundingBox())!.y - box.y).toBeCloseTo(distance, 0)
      await page.waitForTimeout(120)
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      return box
    }
    await page.getByRole('button', { name: /^あ/ }).click()
    await settle(page)
    const box = await drag(40)
    await page.waitForTimeout(300)
    expect((await dialog.boundingBox())!.y).toBeCloseTo(box.y, 0)
    await drag(140)
    await expect(dialog).toHaveCount(0)
    await page.getByRole('button', { name: /^い/ }).click()
    await settle(page)
    const closing = await page.evaluate(() => {
      const sheet = document.querySelector('.st-sheet')!
      document.querySelector<HTMLElement>('.st-sheet-close')!.click()
      return new Promise<string[]>((resolve) => requestAnimationFrame(() => { const style = getComputedStyle(sheet); resolve([style.animationName, style.animationDuration]) }))
    })
    expect(closing).toEqual(['st-sink', '0.18s'])
    await expect(dialog).toHaveCount(0)
  })

  test('切标签红线滑过去；切页面淡出淡入，后退也不出错', async ({ page }) => {
    await page.goto('/study/library')
    const line = () => page.locator('.st-tabs').evaluate((node) => { const style = getComputedStyle(node, '::after'); return [new DOMMatrix(style.transform).e, parseFloat(style.width), style.transitionDuration] as const })
    const [from, width, duration] = await line()
    expect([from, duration]).toEqual([0, '0.22s'])
    await page.locator('.st-tabs button').nth(2).click()
    await expect.poll(async () => (await line())[0]).toBeCloseTo(width * 2, 0)
    // 先走一圈把各页代码下载好；第一次太慢时会退回只淡入。
    for (const [name, landmark] of [['学习', '.st-hub'], ['图鉴', '.st-kana-tile']]) {
      await page.getByRole('link', { name }).click()
      await expect(page.locator(landmark).first()).toBeVisible()
    }
    await page.evaluate(() => {
      const original = document.startViewTransition.bind(document)
      const calls = { count: 0 }
      Object.assign(window, { fades: calls })
      document.startViewTransition = (update) => { calls.count += 1; return original(update) }
    })
    const fades = () => page.evaluate(() => (window as unknown as { fades: { count: number } }).fades.count)
    await page.getByRole('link', { name: '学习' }).click()
    await expect(page.locator('.st-hub')).toBeVisible()
    expect(await fades()).toBe(1)
    // 已经做过交叉淡化，就不再叠一层淡入。
    await expect(page.locator('.st-root')).not.toHaveClass(/is-arriving/)
    await page.goBack()
    await expect(page.getByRole('heading', { name: '图鉴' })).toBeVisible()
    await expect(page.locator('.st-root')).toHaveClass(/is-arriving/)
  })
})
