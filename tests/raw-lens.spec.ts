import { expect, test, type Page } from '@playwright/test'

const CORE_GLUE = ['の', 'は', 'を', 'で', 'に', 'が', 'と', 'も', 'た', 'ない', 'です', 'ます', 'て']

type StoredItem = { lv: number; manual?: boolean; debt?: boolean }
type StoredState = { onboarded: boolean; items: Record<string, StoredItem> }

async function lensState(page: Page): Promise<StoredState> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('rawlens.state.v1') ?? '{}') as StoredState)
}

/** 跳过破冰，但带着 12 个核心胶水进生肉流。 */
async function seedOnboarded(page: Page) {
  await page.addInitScript((glue) => {
    if (localStorage.getItem('rawlens.state.v1')) return
    const items = Object.fromEntries(glue.map((g) => [`g:${g}`, { lv: 3 }]))
    localStorage.setItem('rawlens.state.v1', JSON.stringify({ v: 1, onboarded: true, theme: 'day', items, stats: {}, passed: [] }))
  }, CORE_GLUE)
}

const stage = (page: Page) => page.getByRole('region', { name: '生肉阅读区' })

test('lens route is immersive and the icebreaker writes 12 core glue into the Known Map', async ({ page }) => {
  await page.goto('/lens')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('你已经看懂六成了。')
  await expect(page.locator('audio, video')).toHaveCount(0)

  await page.getByRole('button', { name: '把胶水点亮' }).click()
  await expect(page.getByRole('img', { name: '乃 的草书演变成 の' })).toBeVisible()
  await expect(page.getByText('の = 的')).toBeVisible()
  for (let step = 1; step < 12; step += 1) await page.getByRole('button', { name: '下一个' }).click()
  await page.getByRole('button', { name: /12 个都亮了/ }).click()

  for (let index = 0; index < 5; index += 1) await page.getByRole('button', { name: '看懂了' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('勉強 ≠ 勉强，是「学习」。')
  await page.getByRole('button', { name: /戴上眼镜/ }).click()

  await expect(page.getByRole('tab', { name: '生肉流' })).toHaveAttribute('aria-selected', 'true')
  const state = await lensState(page)
  expect(state.onboarded).toBe(true)
  for (const glue of CORE_GLUE) expect(state.items[`g:${glue}`]?.lv).toBe(3)
})

test('stream: inline gloss, tail bricks, hold-to-check and a gated probe', async ({ page }) => {
  await seedOnboarded(page)
  await page.goto('/lens')
  const area = stage(page)
  await expect(area.locator('p[lang="ja"]')).toHaveText('本日は全品半額、送料無料です。')

  // 顶栏只有一个「裸读 + 图谱」入口；头两句有一行新手微提示。
  await expect(page.getByRole('button', { name: /已知图谱/ })).toHaveCount(1)
  await expect(page.locator('p', { hasText: '点带线词看意思' })).toBeVisible()

  // 单击原位直出 ≤15 字解释，不弹窗。
  await area.locator('[data-tok]', { hasText: '無料' }).click()
  await expect(area.getByText('免费', { exact: true })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // 按住 0.4 秒浮出整句中文，松手消失。
  const hold = page.getByRole('button', { name: /按住/ })
  const box = (await hold.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await expect(page.getByText('今天全场半价，免运费。')).toBeVisible()
  await page.mouse.up()
  await expect(page.getByText('今天全场半价，免运费。')).toHaveCount(0)

  // 长定语句：两个定语胶囊 + 省略主语；点句尾原地裂开。
  for (let step = 0; step < 3; step += 1) await page.keyboard.press('j')
  await expect(area.locator('p[lang="ja"]')).toContainText('思い出せなかった')
  await expect(area.getByRole('button', { name: '折起定语' })).toHaveCount(2)
  await area.locator('[data-tok]', { hasText: '思い出' }).click()
  await expect(area.getByText('倒着读：没能想起来')).toBeVisible()

  // X 光：自动三拍，也可以再按 X 手动快进（1→2→3→退出）。
  await page.keyboard.press('x')
  await expect(area.getByText(/① 先看句尾/)).toBeVisible()
  await page.keyboard.press('x')
  await expect(area.getByText(/② 找 を/)).toBeVisible()
  await page.getByRole('button', { name: /X 光第 2 拍/ }).click()
  await expect(area.getByText(/③ 定语折起/)).toBeVisible()
  await expect(area.getByRole('button', { name: '折起定语' })).toHaveCount(0)
  await page.keyboard.press('x')
  await expect(area.getByRole('button', { name: '折起定语' })).toHaveCount(2)

  // 每 ~10 句一次「指给我看」：答对才允许高危项退潮。
  for (let step = 0; step < 8; step += 1) {
    if (await page.getByText('指给我看').count()) break
    await page.keyboard.press('ArrowDown')
  }
  await expect(page.getByText('指给我看')).toBeVisible()
  await expect(area.locator('p[lang="ja"]')).toContainText('勉強')
  await area.locator('[data-tok]').first().click()
  await expect(area.getByText('不是这块，再找找。')).toBeVisible()
  expect((await lensState(page)).items['f:勉強']?.lv ?? 0).toBeLessThan(3)
  await area.locator('[data-tok]', { hasText: '勉強' }).click()
  await expect(area.getByText(/^对。勉強 ≠ 勉强/)).toBeVisible()
  expect((await lensState(page)).items['f:勉強']?.lv).toBe(3)
})

test('paste lens analyses arbitrary Japanese offline with the same Known Map', async ({ page }) => {
  await seedOnboarded(page)
  const apiCalls: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/')) apiCalls.push(request.url())
  })
  await page.goto('/lens')
  await page.getByRole('tab', { name: '透镜' }).click()
  await page.getByLabel('粘贴任意日文').fill('そんなこと言ってねぇっつってんだろ！テンション上がりすぎて昨日ほとんど寝られなかった。')

  const rows = page.locator('ol > li')
  await expect(rows).toHaveCount(2)
  await expect(page.getByText('本地引擎，离线即时')).toBeVisible()

  // 口语缩约：原地裂开 + 标准形还原层。
  await rows.nth(0).locator('[data-tok]', { hasText: '言って' }).click()
  await expect(rows.nth(0).getByText('言ってない + と言っている')).toBeVisible()

  // 片假名：罗马音解码条 + 四类标签 + 和制提示。
  await rows.nth(1).locator('[data-tok]', { hasText: 'テンション' }).click()
  await expect(rows.nth(1).getByText('te-n-sho-n')).toBeVisible()
  await expect(rows.nth(1).getByText('⚠和制')).toBeVisible()

  // 已掌握的核心胶水不再有下划线，没配 LLM 接口就一个请求都不发。
  await page.getByLabel('粘贴任意日文').fill('昨日、東京の映画館で友達と映画を見た。')
  await expect(rows).toHaveCount(1)
  await expect(rows.first().locator('[data-u]')).toHaveCount(0)
  expect(apiCalls).toEqual([])
})

test('katakana decoder: 30 silent words, confusable shapes, and the Known Map katakana tab', async ({ page }) => {
  await seedOnboarded(page)
  await page.goto('/lens')
  await page.getByRole('button', { name: /已知图谱/ }).click()
  await page.getByRole('button', { name: /片假名 30 词无声破译/ }).click()

  const decoder = page.getByRole('dialog', { name: '片假名 30 词破译' })
  await expect(decoder).toBeVisible()
  await expect(decoder.locator('audio, video')).toHaveCount(0)

  // 先只给片假名；点一下才逐字反推。
  const first = decoder.getByRole('button', { name: /ゲ/ })
  await expect(decoder.getByText('游戏', { exact: true })).toHaveCount(0)
  await first.click()
  await expect(first).toContainText('ge')
  await expect(first).toContainText('mu')
  await expect(decoder.getByText('游戏', { exact: true })).toBeVisible()

  for (let group = 1; group < 5; group += 1) await decoder.getByRole('button', { name: '下一组' }).click()
  await expect(decoder.getByRole('button', { name: /ヲ/ })).toBeVisible()
  await decoder.getByRole('button', { name: '最后看四组易混字形' }).click()
  await expect(decoder.getByRole('img', { name: 'シ 的笔画走向' })).toBeVisible()
  await expect(decoder.getByRole('img', { name: 'マ 的笔画走向' })).toBeVisible()
  await decoder.getByRole('button', { name: /破译完了/ }).click()
  await expect(decoder).toHaveCount(0)

  const state = await lensState(page)
  expect(state.items['k:ゲーム']?.lv).toBe(3)
  expect(state.items['k:ヲタク']?.lv).toBe(3)

  // 图谱里的第 4 个 Tab：片假名，按四类标签分组，可以手动拨开关。
  await page.getByRole('button', { name: /已知图谱/ }).click()
  await page.getByRole('tab', { name: /片假名/ }).click()
  for (const tag of ['外来语', '缩写', '强调词', '拟声词']) await expect(page.getByRole('heading', { name: new RegExp(tag) })).toBeVisible()
  const cell = page.locator('aside button[aria-pressed]', { hasText: 'テンション' })
  await expect(cell).toHaveAttribute('aria-pressed', 'false')
  await cell.click()
  await expect(cell).toHaveAttribute('aria-pressed', 'true')
})

test('long tail bricks keep the sentence-final mark on the same row', async ({ page }) => {
  await seedOnboarded(page)
  await page.goto('/lens')
  const area = stage(page)
  await expect(area.locator('p[lang="ja"]')).toHaveText('本日は全品半額、送料無料です。')
  await page.keyboard.press('j')
  await expect(area.locator('p[lang="ja"]')).toContainText('言ってねぇっつってんだろ')
  await area.locator('[data-tok]', { hasText: '言って' }).click()
  await expect(area.getByText('言ってない + と言っている + のだろう')).toBeVisible()

  const bricks = area.locator('[class*="bricks"]')
  const mark = bricks.getByText('！', { exact: true })
  await expect(mark).toBeVisible()
  const rows = await bricks.locator('[class*="brickTx"]').evaluateAll((nodes) => [...new Set(nodes.map((node) => Math.round(node.getBoundingClientRect().top)))])
  expect(rows.length).toBeLessThanOrEqual(2)
  const lastBrick = (await bricks.locator('[class*="brickTx"]').last().boundingBox())!
  const markBox = (await mark.boundingBox())!
  expect(Math.abs(markBox.y - lastBrick.y)).toBeLessThan(12)
  expect(markBox.x).toBeGreaterThan(lastBrick.x)
})
