#!/usr/bin/env node
/**
 * 「日语只读课」构建期静态校验器。任何一项不达标即 exit(1)。
 *
 *   node scripts/verify-read-course.mjs            # 全量校验
 *   node scripts/verify-read-course.mjs --verbose  # 额外打印每课明细
 *
 * 校验内容：
 *  A. 60 课条目表：分值守恒（每课 6 分、全程 360 分）、依赖无环且不超前、假名逐字只解锁一次、
 *     条目写法本身不含未解锁假名、片假名每课最多 3 个。
 *  B. 前 15 课正文：
 *     1. 零超纲假名：任何句子里的任何假名，都必须在当时已解锁（温故只能用上一课为止的假名；
 *        新知卡片只能用到本卡为止的假名）。
 *     2. 零超纲词与语法：纯假名小块必须对应已教条目；含汉字小块必须有释义；需要单独教的汉字词不得提前出现。
 *     3. 重现间隔：每个条目必须在 n+1、n+3(±1)、n+7(±1) 课的固定正文里真实重现。
 *     4. 理解检查点：每课数量达标；引入 ない / た 之后必须有「同汉字、只差假名」的对比题。
 *     5. 恒定负荷：每课 5–6.5 分（本课程实际恒为 6 分）。
 */
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const verbose = process.argv.includes('--verbose')

/**
 * 课程数据是 TypeScript。这里只用项目本来就有的 typescript 把 src/data/read-course
 * 逐个文件转成 ESM 放进临时目录再导入，不依赖额外的打包器。
 */
async function loadData() {
  const source = join(root, 'src/data/read-course')
  const out = join(root, 'node_modules', '.tmp', 'read-course-data')
  await rm(out, { recursive: true, force: true })

  const walk = async (dir) => {
    const files = []
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) files.push(...(await walk(full)))
      else if (entry.name.endsWith('.ts')) files.push(full)
    }
    return files
  }

  for (const file of await walk(source)) {
    const code = ts.transpileModule(await readFile(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, verbatimModuleSyntax: true },
      fileName: file,
    }).outputText
    // 相对导入补上扩展名，Node 才能直接解析。
    const linked = code.replace(/(from\s+['"])(\.{1,2}\/[^'"]+)(['"])/g, '$1$2.mjs$3')
    const target = join(out, relative(source, file)).replace(/\.ts$/, '.mjs')
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, linked)
  }
  return import(`${pathToFileURL(join(out, 'index.mjs')).href}?t=${Date.now()}`)
}

const data = await loadData()
const {
  SYLLABUS,
  ALL_ITEMS,
  ITEM_BY_ID,
  LESSONS,
  LEXICON,
  SEASONS,
  PLAYABLE_LESSONS,
  TOTAL_LESSONS,
  TOTAL_POINTS,
  parseJa,
  jaText,
  needsUnlock,
  isCharUnlocked,
  isKana,
  isKanji,
  isHiragana,
  isKatakana,
  isAllKana,
  hasKanji,
  kanaBaseOf,
  kanjiSkeleton,
  HIRAGANA_46,
  KATAKANA_46,
} = data

const errors = []
const notes = []
const err = (where, message) => errors.push(`[${where}] ${message}`)
const near = (a, b) => Math.abs(a - b) < 1e-9

/* ════════════════════════ A. 条目表 ════════════════════════ */

const HIRA_VOICED = [...'がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ']
const HIRA_SMALL = [...'っゃゅょ']
const KATA_SMALL_VOWEL = [...'ァィゥェォ']

function kanaCost(item, known) {
  let cost = 0
  const seen = new Set(known)
  for (const ch of item.kana) {
    if (ch === 'ー') cost += 0.25
    else if (isHiragana(ch)) {
      const base = kanaBaseOf(ch)
      cost += base !== ch && seen.has(base) ? 0.25 : 0.5
    } else if (KATA_SMALL_VOWEL.includes(ch)) cost += 0.1
    else if (ch === 'ヴ') cost += 0.25
    else cost += 0.5
    seen.add(ch)
  }
  return Math.round(cost * 100) / 100
}

function checkSyllabus() {
  if (SYLLABUS.length !== TOTAL_LESSONS) err('条目表', `应有 ${TOTAL_LESSONS} 课，实际 ${SYLLABUS.length} 课`)
  const ids = new Set()
  const position = new Map()
  const unlocked = new Set()
  const formOwner = new Map()
  let total = 0

  SYLLABUS.forEach((lesson, index) => {
    const where = `第 ${lesson.n} 课`
    if (lesson.n !== index + 1) err(where, `课次不连续（位置 ${index + 1}）`)
    const season = SEASONS.find((s) => lesson.n >= s.from && lesson.n <= s.to)
    if (!season || season.n !== lesson.season) err(where, '季归属错误')
    if (lesson.week < 1 || lesson.week > 9) err(where, `周归属越界：${lesson.week}`)
    if (!lesson.title || !lesson.theme) err(where, '缺标题或主题预告')
    if (lesson.playable !== lesson.n <= PLAYABLE_LESSONS) err(where, 'playable 标记与可学范围不符')

    const sum = lesson.items.reduce((acc, item) => acc + item.pts, 0)
    total += sum
    if (sum < 5 || sum > 6.5) err(where, `负荷越界：${sum} 分（要求 5–6.5）`)
    if (!near(sum, 6)) err(where, `负荷不是恒定 6 分：${sum}`)
    const maxItems = lesson.playable ? 9 : 14
    if (lesson.items.length < 5 || lesson.items.length > maxItems) err(where, `条目数 ${lesson.items.length} 不在 5–${maxItems} 之间`)

    let katakanaBase = 0
    lesson.items.forEach((item, itemIndex) => {
      const at = `${where} · ${item.id}`
      if (ids.has(item.id)) err(at, '条目 ID 重复')
      ids.add(item.id)
      position.set(item.id, [lesson.n, itemIndex])
      if (!/^[a-z]\.[a-z0-9]+$/.test(item.id)) err(at, 'ID 格式应为 x.name')
      if (!item.label || !item.gloss) err(at, '缺写法或释义')
      if ([...item.gloss].length > 20) err(at, `释义超过 20 字：${item.gloss}`)
      if (item.pts <= 0 || !near((item.pts * 4) % 1, 0)) err(at, `分值应为 0.25 的倍数：${item.pts}`)

      const cost = kanaCost(item, unlocked)
      const meaning = Math.round((item.pts - cost) * 100) / 100
      if (meaning < 0) err(at, `分值 ${item.pts} 低于假名负荷 ${cost}`)
      if (item.kind === 'kana' && meaning > 0.5) err(at, `纯假名条目分值偏高：${item.pts}（假名负荷 ${cost}）`)
      if (item.kind !== 'kana' && meaning < 0.25) err(at, `有含义的条目至少要有 0.25 分含义负荷（当前 ${meaning}）`)
      if (meaning > 1.5) err(at, `单条含义负荷过重：${meaning}`)

      for (const ch of item.kana) {
        if (unlocked.has(ch)) err(at, `假名 ${ch} 重复解锁`)
        if (!needsUnlock(ch)) err(at, `${ch} 不是假名`)
        if (isKatakana(ch) && kanaBaseOf(ch) === ch && !KATA_SMALL_VOWEL.includes(ch) && ch !== 'ヴ') {
          katakanaBase += 1
          if (lesson.season !== 2) err(at, `片假名 ${ch} 应在第二季解锁`)
        }
        unlocked.add(ch)
      }
      for (const ch of item.label) {
        if (needsUnlock(ch) && !isCharUnlocked(ch, unlocked)) err(at, `写法「${item.label}」含未解锁假名 ${ch}`)
      }
      for (const form of item.forms) {
        if (formOwner.has(form)) err(at, `写法「${form}」已默认归属 ${formOwner.get(form)}`)
        formOwner.set(form, item.id)
        if (form in LEXICON) err(at, `写法「${form}」同时出现在词表里`)
      }
    })
    if (katakanaBase > 3) err(where, `一课解锁了 ${katakanaBase} 个片假名（上限 3）`)

    // 季末里程碑
    if (lesson.n === 40) {
      const missing = [...HIRAGANA_46, ...HIRA_VOICED, ...HIRA_SMALL, ...KATAKANA_46].filter((ch) => !unlocked.has(ch))
      if (missing.length) err('条目表', `第二季结束时仍未解锁：${missing.join(' ')}`)
    }
  })

  if (!near(total, TOTAL_POINTS)) err('条目表', `全程总分值应为 ${TOTAL_POINTS}，实际 ${total}`)

  // 依赖：存在、不超前、无环
  for (const item of ALL_ITEMS) {
    const [lessonN, itemIndex] = position.get(item.id)
    for (const dep of item.deps) {
      const pos = position.get(dep)
      if (!pos) {
        err(`第 ${lessonN} 课 · ${item.id}`, `前置依赖 ${dep} 不存在`)
        continue
      }
      if (pos[0] > lessonN || (pos[0] === lessonN && pos[1] >= itemIndex)) {
        err(`第 ${lessonN} 课 · ${item.id}`, `前置依赖 ${dep}（第 ${pos[0]} 课）排在自己之后`)
      }
    }
  }
  const state = new Map()
  const visit = (id, trail) => {
    if (state.get(id) === 2) return
    if (state.get(id) === 1) {
      err('条目表', `依赖成环：${[...trail, id].join(' → ')}`)
      return
    }
    state.set(id, 1)
    for (const dep of ITEM_BY_ID[id]?.deps ?? []) if (ITEM_BY_ID[dep]) visit(dep, [...trail, id])
    state.set(id, 2)
  }
  for (const item of ALL_ITEMS) visit(item.id, [])

  // 课纲硬性里程碑
  const lessonOf = (id) => ITEM_BY_ID[id]?.lesson ?? 99
  const within = (id, lo, hi, name) => {
    const n = lessonOf(id)
    if (n < lo || n > hi) err('条目表', `${name} 应在第 ${lo}–${hi} 课引入，实际第 ${n} 课`)
  }
  within('g.nai', 8, 10, 'ない')
  within('g.mashita', 12, 13, 'た（礼貌体）')
  within('g.ta', 12, 13, 'た')
  within('g.te', 15, 16, 'て')
  within('g.teiru', 15, 16, 'ている')
  for (const particle of ['p.no', 'p.wa', 'p.mo', 'p.to', 'p.wo', 'p.de', 'p.ni', 'p.ga', 'p.ka', 'p.kara', 'p.made', 'p.ne', 'p.yo']) {
    within(particle, 1, 20, `助词 ${particle}`)
  }

  return { total }
}

/* ════════════════════════ B. 前 15 课正文 ════════════════════════ */

const KANJI_ITEM_FORMS = ALL_ITEMS.flatMap((item) => item.forms.filter((form) => hasKanji(form)).map((form) => [form, item.id]))

function unlockedBefore(n) {
  const set = new Set()
  for (const lesson of SYLLABUS) {
    if (lesson.n >= n) break
    for (const item of lesson.items) for (const ch of item.kana) set.add(ch)
  }
  return set
}

/**
 * 校验一句日文。
 * scope: { kana:Set<string>, items:Set<string> } —— 此刻学习者已经学过的假名与条目。
 */
function checkSentence(where, dsl, scope) {
  if (!dsl || typeof dsl !== 'string') {
    err(where, '缺日文句子')
    return []
  }
  if (/\s{2,}|^\s|\s$/.test(dsl)) err(where, `分词写法有多余空格：「${dsl}」`)
  const tokens = parseJa(dsl)
  for (const token of tokens) {
    for (const ch of token.s) {
      if (needsUnlock(ch) && !isCharUnlocked(ch, scope.kana)) {
        err(where, `超纲假名「${ch}」出现在「${jaText(dsl)}」（小块 ${token.s}）`)
      }
    }
    if (token.plain) continue
    for (const id of token.items) {
      if (!ITEM_BY_ID[id]) err(where, `小块「${token.s}」引用了不存在的条目 ${id}`)
      else if (!scope.items.has(id)) err(where, `超纲条目 ${id}（第 ${ITEM_BY_ID[id].lesson} 课才教）出现在「${jaText(dsl)}」`)
    }
    if (!token.gloss) err(where, `小块「${token.s}」没有释义（「${jaText(dsl)}」）`)
    else if ([...token.gloss].length > 15) err(where, `小块「${token.s}」释义超过 15 字：${token.gloss}`)
    if (isAllKana(token.s) && token.items.length === 0) {
      err(where, `纯假名小块「${token.s}」没有对应任何已教条目（「${jaText(dsl)}」）`)
    }
    for (const [form, id] of KANJI_ITEM_FORMS) {
      const hit = [...form].length >= 2 ? token.s.includes(form) : token.s === form
      // 小块本身就是一个已教词（大丈夫）时，不再追究它内部碰巧包含的另一个词（丈夫）。
      const ownItem = token.items.some((own) => scope.items.has(own) && ITEM_BY_ID[own].forms.includes(token.s))
      if (hit && !ownItem && !scope.items.has(id)) {
        err(where, `「${form}」需要单独教（${id}，第 ${ITEM_BY_ID[id].lesson} 课），不能提前出现在「${jaText(dsl)}」`)
      }
    }
  }
  return tokens
}

/** 中文解说里引用的日文假名，同样不能超纲。 */
function checkQuoted(where, text, scope) {
  if (!text) return
  for (const ch of text) {
    if (needsUnlock(ch) && !isCharUnlocked(ch, scope.kana)) {
      err(where, `解说文字里出现了还没教的假名「${ch}」：${text}`)
      return
    }
  }
  checkCopy(where, text)
}

function checkCheck(where, check, scope, tally) {
  if (!check) {
    err(where, '缺检查点')
    return
  }
  tally.count += 1
  tally.answers[check.answer] = (tally.answers[check.answer] ?? 0) + 1
  if (check.answer !== 0 && check.answer !== 1) err(where, 'answer 只能是 0 或 1')
  if (!check.q) err(where, '缺问题')
  checkQuoted(where, `${check.q} ${check.why}`, scope)
  if (check.kind === 'meaning') checkQuoted(where, check.options.join(' '), scope)
  if (!check.why) err(where, '缺「一行点破」')
  else if ([...check.why].length > 44) err(where, `「一行点破」超过 44 字：${check.why}`)
  if (!Array.isArray(check.options) || check.options.length !== 2 || check.options[0] === check.options[1]) err(where, '需要两个不同的选项')
  if (!check.items?.length) err(where, '检查点没有标注考查条目')
  for (const id of check.items ?? []) {
    if (!ITEM_BY_ID[id]) err(where, `考查条目 ${id} 不存在`)
    else if (!scope.items.has(id)) err(where, `考查条目 ${id} 此时还没教`)
  }
  if (check.kind === 'meaning') {
    if (check.ja) checkSentence(`${where} · 题干`, check.ja, scope)
    if (check.contrast) err(where, 'contrast 只用于 pick 类')
  } else if (check.kind === 'pick') {
    const texts = check.options.map((option, i) => {
      checkSentence(`${where} · 选项${i + 1}`, option, scope)
      return jaText(option)
    })
    if (check.contrast) {
      tally.contrast += 1
      const [a, b] = texts.map(kanjiSkeleton)
      if (!a) err(where, '对比题选项里没有汉字，起不到防“看汉字蒙”的作用')
      if (a !== b) err(where, `对比题两个选项汉字骨架不同：「${texts[0]}」vs「${texts[1]}」`)
      const NEG = /ない|ません|なかった|なく|ず/
      const PAST = /た。?$|た[、。？！]|ました|でした|だった|かった/
      if (NEG.test(texts[0]) !== NEG.test(texts[1])) tally.negContrast += 1
      if (PAST.test(texts[0]) !== PAST.test(texts[1])) tally.pastContrast += 1
    }
  } else {
    err(where, `未知题型 ${check.kind}`)
  }
  if (check.hinge) {
    const source = [check.ja, ...(check.kind === 'pick' ? check.options : [])].filter(Boolean).map(jaText).join('｜')
    if (source && !source.includes(check.hinge)) err(where, `关键假名「${check.hinge}」不在题目里`)
  }
}

const BANNED_WORDS = ['生肉透镜', 'X 光', 'X光', '裸读率', '已知图谱', '欠账池', '回流', '分值', '核心项']

function checkCopy(where, text) {
  for (const word of BANNED_WORDS) if (text?.includes(word)) err(where, `文案出现黑话「${word}」`)
}

function checkLessons() {
  const report = []
  /** 每课固定正文里出现过的条目 / 假名。 */
  const appear = new Map()
  const NAI = ITEM_BY_ID['g.nai'].lesson
  const TA = ITEM_BY_ID['g.mashita'].lesson

  for (let n = 1; n <= PLAYABLE_LESSONS; n += 1) {
    const where = `第 ${n} 课`
    const syllabus = SYLLABUS[n - 1]
    const lesson = LESSONS.find((entry) => entry.n === n)
    if (!lesson) {
      err(where, '缺正文')
      continue
    }
    const before = { kana: unlockedBefore(n), items: new Set(ALL_ITEMS.filter((item) => item.lesson < n).map((item) => item.id)) }
    const after = { kana: unlockedBefore(n + 1), items: new Set(ALL_ITEMS.filter((item) => item.lesson <= n).map((item) => item.id)) }
    const tally = { count: 0, contrast: 0, negContrast: 0, pastContrast: 0, answers: {} }
    const fixedItems = new Set()
    const fixedKana = new Set()
    const collect = (tokens) => {
      for (const token of tokens) {
        for (const id of token.items) fixedItems.add(id)
        for (const ch of token.s) if (isKana(ch)) fixedKana.add(ch)
      }
    }
    let sentences = 0

    /* ① 温故：只能用上一课为止的东西 */
    if (n === 1) {
      if (lesson.review) err(where, '第 1 课不应有温故')
    } else if (!lesson.review) {
      err(where, '缺温故')
    } else {
      const lines = lesson.review.lines
      checkCopy(`${where} · 温故`, lesson.review.lead)
      if (lines.length < 6 || lines.length > 8) err(`${where} · 温故`, `应为 6–8 句，实际 ${lines.length} 句`)
      const withCheck = lines.filter((line) => line.check)
      if (withCheck.length !== 3) err(`${where} · 温故`, `应恰好有 3 个内嵌小判断，实际 ${withCheck.length} 个`)
      if (lines[0]?.check) err(`${where} · 温故`, '第一句不要带小判断：先让人顺着读两句')
      const flex = lines.filter((line) => line.flex)
      if (flex.length < 3 || flex.length > 5) err(`${where} · 温故`, `可替换为补漏句的句子应为 3–5 句，实际 ${flex.length} 句`)
      lines.forEach((line, i) => {
        const at = `${where} · 温故第 ${i + 1} 句`
        const tokens = checkSentence(at, line.ja, before)
        sentences += 1
        if (!line.zh) err(at, '缺大白话对照')
        checkQuoted(at, line.zh, before)
        if (line.flex && line.check) err(at, '带小判断的句子不能被替换')
        if (!line.flex) collect(tokens)
        if (line.check) checkCheck(`${at} · 小判断`, line.check, before, tally)
      })
    }

    /* ② 今日新知：逐卡递进 */
    const ids = syllabus.items.map((item) => item.id)
    const cardIds = lesson.cards.map((card) => card.item)
    if (ids.join() !== cardIds.join()) err(`${where} · 新知`, `卡片与条目表不一致：\n      条目表 ${ids.join(' ')}\n      卡片   ${cardIds.join(' ')}`)
    const staged = { kana: new Set(before.kana), items: new Set(before.items) }
    lesson.cards.forEach((card, i) => {
      const at = `${where} · 新知「${ITEM_BY_ID[card.item]?.label ?? card.item}」`
      const item = ITEM_BY_ID[card.item]
      if (!item) return
      for (const ch of item.kana) staged.kana.add(ch)
      staged.items.add(item.id)
      const scope = { kana: new Set(staged.kana), items: new Set(staged.items) }
      const tokens = checkSentence(`${at} · 猜一猜`, card.guess?.ja, scope)
      sentences += 1
      if (!card.guess?.zh) err(at, '缺大白话对照')
      const shows = tokens.some((token) => token.items.includes(item.id)) || (item.kana.length > 0 && tokens.some((token) => item.kana.some((ch) => token.s.includes(ch))))
      if (!shows) err(at, `「猜一猜」的句子里没有出现本条目（请用 #${item.id} 标出）`)
      if (!card.plain) err(at, '缺大白话解释')
      else if ([...card.plain].length > 20) err(at, `大白话超过 20 字（${[...card.plain].length}）：${card.plain}`)
      checkQuoted(at, `${card.plain} ${card.hook ?? ''} ${card.confuse?.other ?? ''} ${card.confuse?.tip ?? ''} ${card.guess?.zh ?? ''}`, scope)
      if (!card.checks?.length || card.checks.length > 2) err(at, '每个新项要配 1–2 道即时小判断')
      card.checks?.forEach((check, k) => {
        checkCheck(`${at} · 小判断 ${k + 1}`, check, scope, tally)
        if (!check.items?.includes(item.id)) err(`${at} · 小判断 ${k + 1}`, '应标注考查本条目')
        sentences += 1
      })
      void i
    })

    /* ③ 连载短文 */
    const story = lesson.story
    if (!story?.title || !story?.setup) err(`${where} · 短文`, '缺标题或开场交代')
    checkQuoted(`${where} · 短文`, `${story?.title} ${story?.setup}`, after)
    checkQuoted(`${where} · 小结`, `${lesson.wrap?.teaserLead ?? ''} ${lesson.wrap?.teaser?.zh ?? ''}`, after)
    if (lesson.real) checkQuoted(`${where} · 真实告示`, `${lesson.real.where} ${lesson.real.note} ${lesson.real.lines.map((l) => l.zh).join(' ')}`, after)
    if (lesson.review) checkQuoted(`${where} · 温故`, lesson.review.lead, before)
    checkQuoted(`${where} · 标题`, `${syllabus.title} ${syllabus.theme}`, after)
    if (story.lines.length < 6 || story.lines.length > 12) err(`${where} · 短文`, `应为 6–12 行，实际 ${story.lines.length} 行`)
    story.lines.forEach((line, i) => {
      const at = `${where} · 短文第 ${i + 1} 行`
      collect(checkSentence(at, line.ja, after))
      sentences += 1
      if (!line.zh) err(at, '缺大白话对照')
      checkQuoted(at, `${line.zh} ${line.scene ?? ''} ${line.who ?? ''}`, after)
    })
    if (story.checks?.length !== 2) err(`${where} · 短文`, '文末应有 2 道剧情小判断')
    story.checks?.forEach((check, k) => checkCheck(`${where} · 短文小判断 ${k + 1}`, check, after, tally))

    /* 真实告示小卡片 */
    if (n >= 6) {
      if (!lesson.real) err(where, '第 6 课起每课要附 1 张真实告示／商品说明小卡片')
      else {
        if (!lesson.real.where || !lesson.real.note) err(`${where} · 真实告示`, '缺出处说明或读法提示')
        lesson.real.lines.forEach((line, i) => {
          collect(checkSentence(`${where} · 真实告示第 ${i + 1} 行`, line.ja, after))
          sentences += 1
          if (!line.zh) err(`${where} · 真实告示第 ${i + 1} 行`, '缺大白话对照')
        })
      }
    } else if (lesson.real) {
      notes.push(`第 ${n} 课提前附了真实告示卡片（允许）`)
      lesson.real.lines.forEach((line, i) => collect(checkSentence(`${where} · 真实告示第 ${i + 1} 行`, line.ja, after)))
    }

    /* ④ 小结：下集预告必须现在就能看懂 */
    if (!lesson.wrap?.teaser?.ja) err(`${where} · 小结`, '缺下集预告')
    else {
      checkSentence(`${where} · 下集预告`, lesson.wrap.teaser.ja, after)
      sentences += 1
    }

    /* 检查点数量与对比题 */
    if (tally.count < 6) err(where, `理解检查点只有 ${tally.count} 个（至少 6 个）`)
    const zero = tally.answers[0] ?? 0
    const share = zero / tally.count
    if (share < 0.3 || share > 0.7) err(where, `正确答案位置失衡：第一项占 ${(share * 100).toFixed(0)}%（应在 30%–70%）`)
    if (n >= NAI) {
      if (tally.contrast < 1) err(where, '引入 ない 之后，每课至少 1 道「同汉字、只差假名」对比题')
      if (tally.negContrast < 1) err(where, '引入 ない 之后，每课至少 1 道肯定 / 否定只差词尾的对比题')
    }
    if (n >= TA) {
      if (tally.contrast < 2) err(where, `引入 た 之后，每课至少 2 道「同汉字、只差假名」对比题（实际 ${tally.contrast}）`)
      if (tally.pastContrast < 1) err(where, '引入 た 之后，每课至少 1 道现在 / 过去只差词尾的对比题')
    }

    appear.set(n, { items: fixedItems, kana: fixedKana })
    report.push({
      n,
      title: syllabus.title,
      pts: syllabus.items.reduce((acc, item) => acc + item.pts, 0),
      cards: lesson.cards.length,
      sentences,
      checks: tally.count,
      contrast: tally.contrast,
      kana: after.kana.size,
    })
  }

  /* 重现间隔 */
  const appears = (item, m) => {
    const entry = appear.get(m)
    if (!entry) return false
    if (entry.items.has(item.id)) return true
    return item.kind === 'kana' && item.kana.some((ch) => entry.kana.has(ch))
  }
  let recurrenceChecks = 0
  for (const item of ALL_ITEMS) {
    const n = item.lesson
    if (n > PLAYABLE_LESSONS) continue
    const windows = [
      ['n+1', n + 1, [n + 1]],
      ['n+3', n + 3, [n + 2, n + 3, n + 4]],
      ['n+7', n + 7, [n + 6, n + 7, n + 8]],
    ]
    for (const [name, nominal, lessons] of windows) {
      if (nominal > PLAYABLE_LESSONS) continue
      recurrenceChecks += 1
      const candidates = lessons.filter((m) => m <= PLAYABLE_LESSONS)
      if (!candidates.some((m) => appears(item, m))) {
        err(`重现间隔 · ${item.id}「${item.label}」`, `第 ${n} 课教，但 ${name} 窗口（第 ${candidates.join('/')} 课）的固定正文里没有重现`)
      }
    }
    // 同一课的短文里必须真的用上
    if (!appears(item, n)) err(`第 ${n} 课 · ${item.id}「${item.label}」`, '本课教的条目没有出现在本课短文里')
  }

  return { report, recurrenceChecks }
}

/* ════════════════════════ C. 界面文案黑话扫描 ════════════════════════ */

async function checkUiCopy() {
  const dir = join(root, 'src/pages/read-course')
  let files = []
  try {
    files = (await readdir(dir)).filter((name) => /\.(tsx?|css)$/.test(name)).map((name) => join(dir, name))
  } catch {
    return 0
  }
  files.push(join(root, 'src/pages/ReadCoursePage.tsx'))
  let scanned = 0
  for (const file of files) {
    let text = ''
    try {
      text = await readFile(file, 'utf8')
    } catch {
      continue
    }
    scanned += 1
    // 只看会显示给用户的字符串与 JSX 文本，注释不算。
    const visible = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const word of BANNED_WORDS) {
      if (visible.includes(word)) err(`界面文案 · ${file.replace(`${root}/`, '')}`, `出现黑话「${word}」`)
    }
    if (/待复习\s*\{?[^}]*\}?\s*张/.test(visible)) err(`界面文案 · ${file.replace(`${root}/`, '')}`, '不允许显示「待复习 N 张」')
  }
  return scanned
}

/* ════════════════════════ 运行 ════════════════════════ */

const syllabusResult = checkSyllabus()
const lessonResult = checkLessons()
const uiFiles = await checkUiCopy()

const pad = (value, width) => String(value).padEnd(width, ' ')
console.log('\n日语只读课 · 构建期校验\n')
console.log(`条目表：${SYLLABUS.length} 课 · ${ALL_ITEMS.length} 个条目 · 总分值 ${syllabusResult.total}`)
if (verbose) {
  for (const lesson of SYLLABUS) {
    const sum = lesson.items.reduce((acc, item) => acc + item.pts, 0)
    console.log(`  ${pad(`第 ${lesson.n} 课`, 8)} ${pad(sum, 5)} ${pad(lesson.items.length + ' 项', 6)} ${lesson.title}`)
  }
}
console.log('\n前 15 课正文：')
console.log(`  ${pad('课', 6)}${pad('负荷', 6)}${pad('新项', 6)}${pad('句子', 6)}${pad('检查点', 8)}${pad('对比题', 8)}${pad('已解锁假名', 12)}标题`)
for (const row of lessonResult.report) {
  console.log(`  ${pad(row.n, 6)}${pad(row.pts, 6)}${pad(row.cards, 6)}${pad(row.sentences, 6)}${pad(row.checks, 8)}${pad(row.contrast, 8)}${pad(row.kana, 12)}${row.title}`)
}
console.log(`\n重现间隔：共核对 ${lessonResult.recurrenceChecks} 个「条目 × 窗口」`)
console.log(`界面文案：扫描 ${uiFiles} 个文件`)
for (const note of notes) console.log(`  · ${note}`)

if (errors.length) {
  console.error(`\n✗ 未通过：${errors.length} 个问题\n`)
  for (const message of errors.slice(0, verbose ? errors.length : 120)) console.error(`  ${message}`)
  if (!verbose && errors.length > 120) console.error(`  …其余 ${errors.length - 120} 个问题用 --verbose 查看`)
  process.exit(1)
}
console.log('\n✓ 全部通过：零超纲假名 · 零超纲条目 · 重现间隔 · 检查点 · 负荷守恒\n')
