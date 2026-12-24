import { expect, test, type Page } from '@playwright/test'

/** 会话快照存在 sessionStorage 里，测试据此知道每题的正确答案。 */
interface Snapshot { index: number; log: { correct: boolean }[]; plan: { exercises: Record<string, any>[]; easterEgg: unknown } } // eslint-disable-line @typescript-eslint/no-explicit-any

const PROGRESS_KEY = 'happy-japanese.study.progress.v1'
const SESSION_KEY = 'happy-japanese.study.session.v2'

const snapshot = async (page: Page): Promise<Snapshot> => JSON.parse((await page.evaluate((key) => sessionStorage.getItem(key), SESSION_KEY))!)
const primary = (page: Page) => page.locator('.st-dock .st-btn.is-primary')

async function shot(page: Page, name: string) {
  if (process.env.STUDY_SHOTS) await page.screenshot({ path: `${process.env.STUDY_SHOTS}/${name}.png` })
}

/** 零横向溢出；按钮和链接的热区不小于 44px（正文内嵌的可点文字除外）。 */
async function checkLayout(page: Page, where: string) {
  await page.waitForTimeout(450)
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

async function pickOption(page: Page, exercise: Snapshot['plan']['exercises'][number], right: boolean) {
  const index = exercise.options.findIndex((option: { id: string }) => (option.id === exercise.answerId) === right)
  await page.locator('.st-choice').nth(index).click()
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
      const wanted = right ? exercise.targetSegmentIndexes.filter((at: number) => exercise.segments[at].clickable) : [exercise.segments.find((item: any) => item.clickable && !exercise.targetSegmentIndexes.includes(item.index))?.index ?? exercise.targetSegmentIndexes[0]] // eslint-disable-line @typescript-eslint/no-explicit-any
      const tappable = exercise.segments.filter((item: { clickable: boolean }) => item.clickable)
      for (const at of wanted) await page.locator('.st-seg.is-tappable').nth(tappable.findIndex((item: { index: number }) => item.index === at)).click()
      await page.waitForTimeout(300)
      await primary(page).click()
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
  await expect(page.getByRole('heading', { name: '这一节完成了' })).toBeVisible()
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
      const saved = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), PROGRESS_KEY))!)
      expect(saved.completedSessions).toBe(1)
      await page.getByRole('link', { name: '开始今天这一节' }).click()
      await expect(page).toHaveURL(/mode=recommended/)
    })

  const DRILLS = [
    'mode=recommended', 'mode=kana_group&groupId=h03&kind=kana_choice', 'mode=kana_group&groupId=k10&kind=kana_romaji_input',
    'mode=kana_group&groupId=k09&kind=kana_word_sprint', 'mode=kana_group&groupId=h11&kind=kana_font_hunt',
    'mode=vocab_batch&category=kana_written_kanji', 'mode=vocab_batch&category=katakana_word', 'mode=skeleton_group&groupNo=5', 'mode=reading_level&level=3',
  ]
  for (const [at, query] of DRILLS.entries())
    test(`练习走通：${query}`, async ({ page }) => {
      test.setTimeout(75_000)
      await runSession(page, `/study/session?${query}`, at % 2 === 0)
    })

  test('刷新后接着做，不重复计分；坏地址给出口', async ({ page }) => {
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
    for (const bad of ['mode=nope', 'mode=kana_group&groupId=zz', 'mode=kana_group&groupId=h01&kind=reading_guided', 'mode=skeleton_group', 'mode=vocab_batch&batchNo=99', 'mode=reading_level&level=9']) {
      await page.goto(`/study/session?${bad}`)
      await expect(page.getByRole('heading', { name: '没找到这节练习' }), bad).toBeVisible()
    }
  })

  test('首页：切换方案后预览立刻变，四个模块可达', async ({ page }) => {
    await page.goto('/study')
    await expect(page.locator('.st-preview')).toContainText('认识新假名')
    await checkLayout(page, '首页')
    await shot(page, 'home')
    await page.getByRole('button', { name: '速刷检验版' }).click()
    await expect(page.locator('.st-preview')).toContainText(/这一节 \d+ 题/)
    await expect(page.locator('.st-preview')).not.toContainText('认识新假名')
    await page.reload()
    await expect(page.getByRole('button', { name: '速刷检验版' })).toHaveAttribute('aria-pressed', 'true')
    for (const [name, count] of [['假名', 11], ['骨架', 10], ['词表', 10], ['真文', 4]] as const) {
      await page.locator('.st-tabs button', { hasText: name }).click()
      await expect(page.locator('.st-unit')).toHaveCount(count)
      if (name === '假名') await page.locator('.st-unit-toggle').first().click()
      await checkLayout(page, `首页 ${name}`)
      if (process.env.STUDY_SHOTS) await page.screenshot({ path: `${process.env.STUDY_SHOTS}/home-${name}.png`, fullPage: true })
    }
    await page.locator('.st-tabs button', { hasText: '假名' }).click()
    await page.locator('.st-unit-toggle').first().click()
    await page.getByRole('link', { name: '招牌找字' }).click()
    await expect(page.locator('.st-sign')).toHaveCount(12)
  })

  test('阅读器：筛选、折叠、求助、独立读懂计入进度', async ({ page }) => {
    await page.goto('/study/reader')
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
    await expect(page.getByRole('button', { name: '展开还原层' })).toHaveCount(0)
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
      await page.getByRole('button', { name: '展开还原层' }).click()
      await page.getByRole('button', { name: '查看中文译文' }).click()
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
    await search.fill('てれび')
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
