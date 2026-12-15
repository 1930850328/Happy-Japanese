import { expect, test, type Locator, type Page } from '@playwright/test'

import { ITEM_BY_ID, LESSONS, LEXICON, SYLLABUS, jaText, type Check, type LessonContent } from '../src/data/read-course'
import { buildReview, coverage, lessonsDone } from '../src/pages/read-course/engine'
import type { ReadProgress } from '../src/pages/read-course/store'

const STORAGE_KEY = 'readcourse.progress.v1'
const BANNED = ['生肉透镜', 'X 光', '裸读率', '已知图谱', '欠账池', '回流', '分值', '核心项', '待复习']

/* ───────────── 辅助 ───────────── */

function optionTexts(check: Check): [string, string] {
  return check.kind === 'pick' ? [jaText(check.options[0]), jaText(check.options[1])] : check.options
}

const ALL_CHECKS: Check[] = LESSONS.flatMap((lesson) => [
  ...(lesson.review?.lines.flatMap((line) => (line.check ? [line.check] : [])) ?? []),
  ...lesson.cards.flatMap((card) => card.checks),
  ...lesson.story.checks,
])

/** 根据页面上显示的题干和选项，找到这道题在课程数据里的定义。 */
async function resolveCheck(block: Locator): Promise<Check> {
  const q = await block.getAttribute('data-q')
  const shown = [(await block.locator('[data-option="0"]').innerText()).trim(), (await block.locator('[data-option="1"]').innerText()).trim()]
  const found = ALL_CHECKS.find((check) => check.q === q && optionTexts(check).join('|') === shown.join('|'))
  if (!found) throw new Error(`找不到题目：${q} / ${shown.join(' | ')}`)
  return found
}

let probeSeq = 0

/** 给当前这道题钉一个记号：答完以后它的状态会变，定位器仍然指向同一道题。 */
async function pin(block: Locator): Promise<Locator> {
  const id = await block.evaluate((element, fresh) => {
    const existing = element.getAttribute('data-probe')
    if (existing) return existing
    element.setAttribute('data-probe', fresh)
    return fresh
  }, `probe-${(probeSeq += 1)}-${Date.now()}`)
  return block.page().locator(`[data-probe="${id}"]`)
}

async function answer(block: Locator, how: 'right' | 'wrong' = 'right') {
  const pinned = await pin(block)
  const check = await resolveCheck(pinned)
  const index = how === 'right' ? check.answer : 1 - check.answer
  await pinned.locator(`[data-option="${index}"]`).click()
  await expect(pinned).toHaveAttribute('data-state', how)
  return check
}

/** 把温故 / 热身顺着读完：遇到小判断就答对，直到出现“下一步”按钮。 */
async function drainFlow(page: Page, flow: Locator) {
  const next = page.getByTestId('step-next')
  for (;;) {
    const open = flow.locator('[data-check][data-state="open"]').first()
    await expect(open.or(next)).toBeVisible()
    if (await next.isVisible()) break
    await answer(open)
  }
}

function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => {
    // 断网环境下外部统计脚本加载失败不算页面报错。
    if (message.type() === 'error' && !/Failed to load resource|vercel|ERR_INTERNET|ERR_NAME/i.test(message.text())) errors.push(message.text())
  })
  return errors
}

async function expectNoOverflow(page: Page) {
  const [scrollWidth, innerWidth] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  expect(scrollWidth, '页面不应出现横向溢出').toBeLessThanOrEqual(innerWidth)
}

async function expectNoJargon(page: Page) {
  const text = await page.locator('body').innerText()
  for (const word of BANNED) expect(text, `界面不应出现「${word}」`).not.toContain(word)
}

const TRANSPARENT = 'rgba(0, 0, 0, 0)'

/** 点开一个词之后的版面检查。 */
async function expectTidyGloss(page: Page, tok: Locator) {
  const chip = tok.locator('[data-gloss]')
  const text = tok.locator('[data-tok-text]')
  await expect(chip).toBeVisible()
  // 高亮只在原词上：整个可点区域（含下面撑出来的空）本身没有底色。
  await expect(tok).toHaveCSS('background-color', TRANSPARENT)
  await expect(text).not.toHaveCSS('background-color', TRANSPARENT)
  // 胶囊：有自己的底色、边框和圆角，文字不换行。
  await expect(chip).not.toHaveCSS('background-color', TRANSPARENT)
  await expect(chip).toHaveCSS('border-top-style', 'solid')
  await expect(chip).toHaveCSS('white-space', 'nowrap')
  await expect(async () => {
    const [chipBox, textBox, tokBox] = await Promise.all([chip.boundingBox(), text.boundingBox(), tok.boundingBox()])
    const viewport = page.viewportSize()!
    expect(chipBox && textBox && tokBox).toBeTruthy()
    // 不出屏幕左右边缘。
    expect(chipBox!.x).toBeGreaterThanOrEqual(8)
    expect(chipBox!.x + chipBox!.width).toBeLessThanOrEqual(viewport.width - 8)
    // 落在原词正下方、行与行之间，不压住原词。
    expect(chipBox!.y).toBeGreaterThanOrEqual(textBox!.y + textBox!.height - 12)
    expect(chipBox!.y + chipBox!.height).toBeLessThanOrEqual(tokBox!.y + tokBox!.height + 1)
    // 原词的高亮没有被拉成一条竖条。
    expect(textBox!.height).toBeLessThan(tokBox!.height - 16)
  }).toPass({ timeout: 3000 })
  // 所在的小框放得下时，胶囊留在框内、不压边线。
  const inside = await chip.evaluate((element) => {
    const frame = element.closest('[data-gloss-frame]')?.getBoundingClientRect()
    const box = element.getBoundingClientRect()
    if (!frame || box.width > frame.width - 16) return true
    return box.left >= frame.left + 7 && box.right <= frame.right - 7
  })
  expect(inside, '胶囊不应压住所在小框的边线').toBe(true)
  await expectNoOverflow(page)
}

type Hooks = {
  onReview?: () => Promise<void>
  /** 返回 true 表示这道题已经由钩子自己答完（答错）。 */
  onCardCheck?: (itemId: string, block: Locator) => Promise<boolean>
  onStory?: () => Promise<void>
  onWrap?: () => Promise<void>
}

/** 把一节课从头学到小结页（停在小结，不点完成）。 */
async function playLesson(page: Page, lesson: LessonContent, hooks: Hooks = {}) {
  const root = page.locator(`[data-lesson="${lesson.n}"]`)
  await expect(root).toBeVisible()

  if (lesson.review) {
    const review = page.locator('[data-step="review"]')
    await expect(review).toBeVisible()
    await expect(page.getByTestId('step-next')).toHaveCount(0)
    await hooks.onReview?.()
    await drainFlow(page, review)
    await expectNoOverflow(page)
    await page.getByTestId('step-next').click()
  } else {
    await expect(page.locator('[data-step="review"]')).toHaveCount(0)
  }

  const cards = page.locator('[data-step="cards"]')
  await expect(cards).toBeVisible()
  for (const [index, card] of lesson.cards.entries()) {
    await expect(page.getByTestId('card-counter')).toHaveText(`${index + 1} / ${lesson.cards.length}`)
    await expect(cards.locator(`[data-card="${card.item}"][data-phase="guess"]`)).toBeVisible()
    await page.getByTestId('reveal').click()
    await expect(cards.locator('[data-phase="reveal"]')).toContainText(card.plain)
    await page.getByTestId('to-check').click()
    for (let k = 0; k < card.checks.length; k += 1) {
      const open = cards.locator('[data-check][data-state="open"]')
      await expect(open).toHaveCount(1)
      const block = await pin(open)
      const handled = (await hooks.onCardCheck?.(card.item, block)) ?? false
      if (handled) await page.getByTestId('check-next').click()
      else await answer(block)
      // 答对自动进入下一题；答错点「知道了」。两种情况下旧题都会离场。
      await expect(cards.locator('[data-check]:not([data-state="open"])')).toHaveCount(0)
    }
  }

  const story = page.locator('[data-step="story"]')
  await expect(story).toBeVisible()
  await expect(story.getByRole('heading', { level: 2 })).toHaveText(lesson.story.title)
  await expect(page.getByTestId('step-next')).toBeDisabled()
  await hooks.onStory?.()
  for (let k = 0; k < 2; k += 1) await answer(story.locator('[data-check][data-state="open"]').first())
  await page.getByTestId('toggle-zh').click()
  await expect(story).toContainText(lesson.story.lines[0].zh)
  await expectNoOverflow(page)
  await page.getByTestId('step-next').click()

  const wrap = page.locator('[data-step="wrap"]')
  await expect(wrap).toBeVisible()
  await expect(wrap.locator('li')).toHaveCount(SYLLABUS[lesson.n - 1].items.length)
  await hooks.onWrap?.()
  await expectNoOverflow(page)
  await expectNoJargon(page)
}

async function readProgress(page: Page): Promise<ReadProgress> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}') as ReadProgress, STORAGE_KEY)
}

async function seed(page: Page, progress: Partial<ReadProgress>) {
  await page.addInitScript(
    ([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value)
    },
    [STORAGE_KEY, JSON.stringify({ v: 1, theme: 'day', done: {}, items: {}, lastStudyAt: null, resume: null, ...progress })] as const,
  )
}

const doneThrough = (n: number, at: number) => Object.fromEntries(Array.from({ length: n }, (_, index) => [index + 1, { at, times: 1 }]))

/* ───────────── 两种屏幕下的完整流程 ───────────── */

const VIEWPORTS = [
  { name: '手机 390px', width: 390, height: 844 },
  { name: '桌面 1440px', width: 1440, height: 900 },
]

for (const viewport of VIEWPORTS) {
  test.describe(viewport.name, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } })

    test('首页 → 第 1 课完整通关 → 第 2 课温故补漏', async ({ page }) => {
      test.setTimeout(240_000)
      const errors = watchErrors(page)
      await page.goto('/read')

      // 首页：一眼知道学什么、点哪里。
      await expect(page.getByRole('heading', { level: 1 })).toContainText('日语只读课')
      await expect(page.getByRole('heading', { level: 1 })).toContainText('60 课看懂生肉')
      await expect(page.getByTestId('progress-line')).toContainText('已学 0 / 60 课')
      await expect(page.getByTestId('progress-line')).toContainText('日常日推覆盖率 30%')
      await expect(page.getByTestId('hero')).toContainText('第 1 课')
      await expect(page.getByTestId('hero')).toContainText(`《${SYLLABUS[0].title}》`)
      await expect(page.getByTestId('hero')).toContainText('分钟')
      await expect(page.getByTestId('start-lesson')).toHaveText(/开始学习/)
      await expect(page.locator('nav')).toHaveCount(0)
      await expect(page.locator('[data-testid^="lesson-"]')).toHaveCount(60)
      await expect(page.locator('a[data-testid="lesson-15"]')).toHaveCount(1)
      await expect(page.locator('a[data-testid="lesson-16"]')).toHaveCount(0)
      await expect(page.getByTestId('lesson-16')).toContainText('预告')
      await expect(page.getByTestId('warmup-hint')).toHaveCount(0)
      await expectNoOverflow(page)
      await expectNoJargon(page)

      // 第 1 课：没有温故；故意把「大家」答错一次，并在短文里点一个词。
      await page.getByTestId('start-lesson').click()
      await expect(page).toHaveURL(/\/read\/1$/)
      await playLesson(page, LESSONS[0], {
        onCardCheck: async (itemId, block) => {
          if (itemId !== 'w.oya') return false
          const check = await answer(block, 'wrong')
          await expect(block.locator('[data-why]')).toHaveText(check.why)
          return true
        },
        onStory: async () => {
          // 门牌框里的词、便条里的单字词：只高亮原词，释义是一枚不出屏、不被裁切的独立小胶囊。
          for (const word of ['山田荘', '李', '大家']) {
            const tok = page.locator('[data-step="story"] [data-tok]', { hasText: word }).first()
            await tok.click()
            await expectTidyGloss(page, tok)
            await tok.click()
          }
          const token = page.locator('[data-step="story"] [data-tok]', { hasText: '部屋' }).first()
          await token.click()
          await expect(token.locator('[data-gloss]')).toContainText('房间')
          await expect(page.getByRole('dialog')).toHaveCount(0)
          await token.click()
          await expect(token.locator('[data-gloss]')).toHaveCount(0)
        },
        onWrap: async () => {
          await expect(page.getByTestId('coverage-delta')).toContainText('30%')
          await expect(page.getByTestId('finish-lesson')).toHaveText(/完成本课/)
        },
      })

      let progress = await readProgress(page)
      expect(progress.items['w.oya'].wrong).toBe(1)
      expect(progress.items['w.heya'].taps).toBe(1)
      expect(progress.done[1]).toBeUndefined()

      // 连学下一课：第 2 课的温故里，无缝换进了「大家」的补漏句，但没有任何“待复习”数字。
      await page.getByTestId('continue-next').click()
      await expect(page).toHaveURL(/\/read\/2$/)
      progress = await readProgress(page)
      expect(progress.done[1]?.times).toBe(1)

      await playLesson(page, LESSONS[1], {
        onReview: async () => {
          const review = page.locator('[data-step="review"]')
          await expect(review.locator('[data-unit]').first().locator('[data-check]')).toHaveCount(0)
          // 把温故读完之前先数一数：补漏句会随着阅读逐步出现。
          await expectNoJargon(page)
        },
      })
      const flow = await readProgress(page)
      expect(flow.items['w.oya'].right, '补漏句里答对后应记一次').toBeGreaterThanOrEqual(1)

      await page.getByTestId('finish-lesson').click()
      await expect(page).toHaveURL(/\/read$/)
      await expect(page.getByTestId('hero')).toContainText('第 3 课')
      await expect(page.getByTestId('lesson-1')).toHaveAttribute('data-state', 'done')
      await expect(page.getByTestId('lesson-3')).toHaveAttribute('data-state', 'next')
      const line = await page.getByTestId('progress-line').innerText()
      const [, lessons, cover] = line.match(/已学\s*(\d+)\s*\/\s*60\s*课.*覆盖率\s*(\d+)%/s) ?? []
      expect(Number(lessons)).toBe(2)
      expect(Number(cover)).toBeGreaterThan(30)

      // 复习已学词：只有学过的东西，没有数字任务。
      await page.getByRole('button', { name: '复习已学词' }).click()
      const sheet = page.getByRole('dialog', { name: '复习已学词' })
      await expect(sheet.getByRole('button', { name: 'の，读 no' })).toBeVisible()
      await expect(sheet).toContainText('大家')
      await expect(sheet).not.toContainText('ます')
      await expectNoOverflow(page)
      await sheet.getByRole('button', { name: '关闭' }).click()
      await expect(sheet).toHaveCount(0)

      expect(errors).toEqual([])
    })

    test('第 2 课温故：有薄弱项时出现补漏句', async ({ page }) => {
      await seed(page, { done: doneThrough(1, Date.now()), items: { 'w.oya': { wrong: 1, right: 0, taps: 0, debt: 2 }, 'p.wa': { wrong: 0, right: 0, taps: 2, debt: 2 } }, lastStudyAt: Date.now() })
      await page.goto('/read/2')
      const review = page.locator('[data-step="review"]')
      await expect(review.locator('[data-unit]').first()).toBeVisible()
      await drainFlow(page, review)
      const total = LESSONS[1].review!.lines.length
      await expect(review.locator('[data-unit]')).toHaveCount(total)
      await expect(review.locator('[data-unit][data-patched]')).toHaveCount(2)
      await expect(review.locator('[data-check]')).toHaveCount(3)
      await expect(review).toContainText('再看一眼')
      await expectNoJargon(page)
      await expectNoOverflow(page)
    })

    test('第 10 课：否定干扰项只差句尾假名', async ({ page }) => {
      test.setTimeout(180_000)
      const errors = watchErrors(page)
      await seed(page, { done: doneThrough(9, Date.now()), lastStudyAt: Date.now() })
      await page.goto('/read/10')

      let sawContrast = false
      await playLesson(page, LESSONS[9], {
        onCardCheck: async (itemId, block) => {
          if (itemId !== 'g.dewa') return false
          // 两个选项汉字完全一样，只差「です / ではありません」。
          await expect(block.locator('[data-option="0"]')).toHaveText('ここは出口です。')
          await expect(block.locator('[data-option="1"]')).toHaveText('ここは出口ではありません。')
          const check = await answer(block, 'wrong')
          await expect(block.locator('[data-why]')).toContainText('ではありません')
          expect(check.contrast).toBe(true)
          sawContrast = true
          return true
        },
        onStory: async () => {
          await expect(page.locator('[data-real]')).toContainText('芝生に入らないでください。')
        },
      })
      expect(sawContrast).toBe(true)
      const progress = await readProgress(page)
      expect(progress.items['g.dewa'].wrong).toBe(1)
      expect(progress.items['g.dewa'].debt).toBeGreaterThan(0)
      expect(errors).toEqual([])
    })

    test('第 13 课：过去时态只差句尾假名', async ({ page }) => {
      test.setTimeout(180_000)
      const errors = watchErrors(page)
      await seed(page, { done: doneThrough(12, Date.now()), lastStudyAt: Date.now() })
      await page.goto('/read/13')

      const seen: string[] = []
      await playLesson(page, LESSONS[12], {
        onCardCheck: async (itemId, block) => {
          if (itemId === 'g.ta' && seen.length === 0) {
            await expect(block.locator('[data-option="0"]')).toHaveText('駅に行く。')
            await expect(block.locator('[data-option="1"]')).toHaveText('駅に行った。')
            seen.push(itemId)
          }
          if (itemId === 'g.nakatta') {
            await expect(block.locator('[data-option="0"]')).toHaveText('会社に行った。')
            await expect(block.locator('[data-option="1"]')).toHaveText('会社に行かなかった。')
            seen.push(itemId)
          }
          return false
        },
      })
      expect(seen).toEqual(['g.ta', 'g.nakatta'])
      expect(errors).toEqual([])
    })

    test('第 15 课通关 → 夜间模式', async ({ page }, testInfo) => {
      test.setTimeout(180_000)
      const errors = watchErrors(page)
      await seed(page, { done: doneThrough(14, Date.now()), lastStudyAt: Date.now() })
      await page.goto('/read/15')
      await playLesson(page, LESSONS[14], {
        onWrap: async () => {
          await expect(page.getByTestId('continue-next')).toHaveCount(0)
        },
      })
      await page.getByTestId('finish-lesson').click()
      await expect(page).toHaveURL(/\/read$/)
      await expect(page.getByTestId('lesson-15')).toHaveAttribute('data-state', 'done')
      await expect(page.getByTestId('hero')).toContainText('前 15 课已全部学完')
      await expect(page.getByTestId('progress-line')).toContainText('已学 15 / 60 课')

      // 夜间模式：护眼底色，刷新后仍然保持。
      const root = page.locator('[data-theme]')
      await expect(root).toHaveAttribute('data-theme', 'day')
      await expect(root).toHaveCSS('background-color', 'rgb(250, 248, 244)')
      await page.getByTestId('theme-toggle').click()
      await expect(root).toHaveAttribute('data-theme', 'night')
      await expect(root).toHaveCSS('background-color', 'rgb(23, 22, 20)')
      await page.reload()
      await expect(page.locator('[data-theme]')).toHaveAttribute('data-theme', 'night')
      await page.goto('/read/3')
      await expect(page.locator('[data-theme]')).toHaveCSS('background-color', 'rgb(23, 22, 20)')
      await expect(page.locator('[data-step="review"]')).toBeVisible()
      await expectNoOverflow(page)
      await page.screenshot({ path: testInfo.outputPath(`read-course-night-${viewport.width}.png`) })
      expect(errors).toEqual([])
    })
  })
}

/* ───────────── 与屏幕无关的行为 ───────────── */

test('隔了几天：首页温和提示，一键热身回顾', async ({ page }) => {
  const fourDaysAgo = Date.now() - 4 * 86_400_000
  await seed(page, { done: doneThrough(3, fourDaysAgo), lastStudyAt: fourDaysAgo })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/read')
  await expect(page.getByTestId('warmup-hint')).toContainText('隔了几天，先花 3 分钟热身回顾')
  await expectNoJargon(page)
  await page.getByRole('link', { name: '开始回顾' }).click()
  await expect(page).toHaveURL(/\/read\/warmup$/)
  const flow = page.locator('[data-step="review"]')
  await drainFlow(page, flow)
  await page.getByTestId('step-next').click()
  await expect(page).toHaveURL(/\/read$/)
  await expect(page.getByTestId('warmup-hint')).toHaveCount(0)
  await expect(page.getByTestId('hero')).toContainText('第 4 课')
})

test('同一项错满 3 次：原地给出形近对比', async ({ page }) => {
  await seed(page, { done: doneThrough(3, Date.now()), items: { 'g.masen': { wrong: 2, right: 0, taps: 0, debt: 4 } }, lastStudyAt: Date.now() })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/read/4')
  const review = page.locator('[data-step="review"]')
  await drainFlow(page, review)
  await page.getByTestId('step-next').click()
  await page.getByTestId('reveal').click()
  await page.getByTestId('to-check').click()
  const block = await pin(page.locator('[data-step="cards"] [data-check]'))
  await answer(block, 'wrong')
  await expect(block.locator('[data-confuse]')).toContainText('ます')
  await expect(block.locator('[data-confuse]')).toContainText('ません')
  await expectNoOverflow(page)
})

test('学到一半离开，回来接着学', async ({ page }) => {
  await seed(page, { done: doneThrough(1, Date.now()), lastStudyAt: Date.now() })
  await page.goto('/read/2')
  const review = page.locator('[data-step="review"]')
  await drainFlow(page, review)
  await page.getByTestId('step-next').click()
  await expect(page.locator('[data-step="cards"]')).toBeVisible()
  await page.goto('/read')
  await expect(page.getByTestId('start-lesson')).toHaveText(/继续学习/)
  await page.getByTestId('start-lesson').click()
  await expect(page.locator('[data-step="cards"]')).toBeVisible()
})

test('旧 /lens 已移除，首页主按钮进入 /read', async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }))
  await page.goto('/lens')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByText('生肉透镜')).toHaveCount(0)
  // 顶栏按钮和 Hero 主按钮都进 /read。
  await expect(page.getByRole('banner').getByRole('link', { name: '开始学习' })).toHaveAttribute('href', '/read')
  await expect(page.getByRole('link', { name: '开始 60 课只读课' })).toHaveAttribute('href', '/read')
  await page.getByRole('banner').getByRole('link', { name: '开始学习' }).click()
  await expect(page).toHaveURL(/\/read$/)
  await page.goBack()
  await page.getByRole('link', { name: '开始 60 课只读课' }).click()
  await expect(page).toHaveURL(/\/read$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('日语只读课')
  // 旧课程路由仍在。
  await page.goto('/course')
  await expect(page).toHaveURL(/\/course$/)
  // 不存在的课次回到课程首页。
  await page.goto('/read/16')
  await expect(page).toHaveURL(/\/read$/)
  await page.goto('/read/warmup')
  await expect(page).toHaveURL(/\/read$/)
})

/* ───────────── 纯逻辑 ───────────── */

const emptyProgress = (): ReadProgress => ({ v: 1, theme: 'day', done: {}, items: {}, lastStudyAt: null, resume: null })

test('温故组装：默认是上一集回顾；有薄弱项时最多换进 5 句，且始终 3 个小判断', () => {
  for (const lesson of LESSONS.filter((entry) => entry.review)) {
    const plain = buildReview(lesson.n, emptyProgress())
    expect(plain.map((unit) => unit.line.ja)).toEqual(lesson.review!.lines.map((line) => line.ja))
    expect(plain.filter((unit) => unit.check)).toHaveLength(3)
    expect(plain[0].check).toBeUndefined()

    const weak = emptyProgress()
    for (const item of SYLLABUS.slice(0, lesson.n - 1).flatMap((entry) => entry.items)) weak.items[item.id] = { wrong: 1, right: 0, taps: 0, debt: 2 }
    const patched = buildReview(lesson.n, weak)
    const flex = lesson.review!.lines.filter((line) => line.flex).length
    expect(patched).toHaveLength(lesson.review!.lines.length)
    expect(patched.filter((unit) => unit.patched)).toHaveLength(Math.min(5, flex))
    expect(patched.filter((unit) => unit.check)).toHaveLength(3)
    expect(patched[0].check).toBeUndefined()
    // 固定句（承担重现间隔的句子）一句都不能被换掉。
    lesson.review!.lines.forEach((line, index) => {
      if (!line.flex) expect(patched[index].line.ja).toBe(line.ja)
    })
  }
})

test('进度数字：已学课数与覆盖率', () => {
  const all = emptyProgress()
  for (const lesson of SYLLABUS) all.done[lesson.n] = { at: 0, times: 1 }
  expect(lessonsDone(all)).toBe(60)
  expect(coverage(all)).toBe(92)
  expect(lessonsDone(emptyProgress())).toBe(0)
  expect(coverage(emptyProgress())).toBe(30)

  const one = emptyProgress()
  one.done[1] = { at: 0, times: 1 }
  expect(lessonsDone(one)).toBe(1)
  const clean = coverage(one)
  for (const item of SYLLABUS[0].items) one.items[item.id] = { wrong: 1, right: 0, taps: 0, debt: 2 }
  expect(coverage(one), '还在补漏的条目不计入覆盖率').toBeLessThan(clean)
  expect(lessonsDone(one)).toBe(1)
})

test('课程数据：安い 是需要单独教的假朋友，不在可猜词表里', () => {
  expect(LEXICON['安い']).toBeUndefined()
  const item = ITEM_BY_ID['w.yasui']
  expect(item.kind).toBe('falseFriend')
  expect(item.lesson).toBeGreaterThan(15)
  // 前 15 课正文里一处都不能出现。
  const text = JSON.stringify(LESSONS)
  expect(text).not.toContain('安い')
  expect(text).not.toContain('安く')
})
