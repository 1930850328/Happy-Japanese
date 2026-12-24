import type { KanaConfusable, KanaItem, KanaWord } from '../../../generated/content/types.ts'
import { isTaughtKana, romajiLabel, type ContentRepo } from '../contentRepo.ts'
import type { Rng } from '../rng.ts'
import { isWordRomajiAccepted, kanaUnits, normalizeRomaji } from '../text.ts'
import type { ExerciseGenerator, GeneratorContext, KanaWordSprintExercise, RealJapaneseEgg, SignFontStyle } from '../types.ts'
import { baseOf, buildOptions, pickUnused } from './shared.ts'

export const FONTS: readonly SignFontStyle[] = ['gothic', 'mincho', 'rounded', 'handwritten']
const DUEL_TIME_LIMIT_MS = 4000
const RECALL_TARGET_MS = 1500
const SPRINT_WORDS = 4
const SPRINT_MS_PER_CHAR = 500

const sameSound = (a: KanaItem, b: KanaItem) => a.accepted_romaji.some((romaji) => b.accepted_romaji.includes(romaji))
const hasReading = (item: KanaItem) => item.category !== 'chouon' && item.category !== 'sokuon'

/** 编排器没说见过哪些时，按教学顺序推定：到 maxKanaOrder 为止都学过。 */
function seenKana(ctx: GeneratorContext, target: KanaItem): ReadonlySet<string> {
  if (ctx.seenKana) return new Set([...ctx.seenKana, target.char])
  const limit = Math.max(ctx.maxKanaOrder, ctx.repo.groupOrder(target.group_id))
  return new Set(ctx.repo.kana.kana.filter((item) => isTaughtKana(item) && ctx.repo.groupOrder(item.group_id) <= limit).map((item) => item.char))
}

/** 每出一题都要翻一遍词表，拆好的假名记下来，免得反复拆。 */
const unitCache = new WeakMap<KanaWord, ReturnType<typeof kanaUnits>>()
function unitsOf(word: KanaWord) {
  let units = unitCache.get(word)
  if (!units) unitCache.set(word, (units = kanaUnits(word.surface)))
  return units
}

const isReadable = (word: KanaWord, seen: ReadonlySet<string>) =>
  word.word_type !== 'kanji_kana' && unitsOf(word).every((unit) => seen.has(unit.text))

/**
 * 干扰假名：先易混，再同组，最后同一套假名里其他学过的。都不和目标同音，也绝不出现没学过的字形。
 * readingsOnly：只借用读音（罗马音拼块），字形不会露出来，学过的不够时可以用后面的补足。
 */
function distractorKana(ctx: GeneratorContext, target: KanaItem, readingsOnly = false): KanaItem[] {
  const { repo, rng } = ctx
  const confusable = (repo.confusablesByChar.get(target.char) ?? []).flatMap((entry) => entry.members.flatMap((member) => repo.kanaByChar.get(member) ?? []))
  const group = repo.coreKanaByGroup.get(target.group_id) ?? []
  const script = (repo.kanaByScript.get(target.script) ?? []).filter(isTaughtKana)
  const seen = seenKana(ctx, target)
  const learned = [confusable, group, script].map((items) => items.filter((item) => seen.has(item.char)))
  const ordered = [...learned, ...(readingsOnly ? [script] : [])].flatMap((items) => rng.shuffle(items))
  const usable = [...new Set(ordered)].filter((item) => item.id !== target.id && item.script === target.script && !sameSound(item, target))
  // 单字配单字、拗音配拗音，免得靠长短就能猜出答案。
  const sameShape = (item: KanaItem) => item.char.length === target.char.length
  return [...usable.filter(sameShape), ...usable.filter((item) => !sameShape(item))]
}

/** 依次取，保证读音互不重复。 */
function takeDistinctSounds(items: readonly KanaItem[], count: number): KanaItem[] {
  const picked: KanaItem[] = []
  for (const item of items) {
    if (picked.length === count) break
    if (!picked.some((other) => sameSound(other, item))) picked.push(item)
  }
  return picked
}

const containsKana = (word: KanaWord, char: string) => unitsOf(word).some((unit) => unit.text === char)

/** 不含汉字、每个假名都见过的词。 */
function readableWords(ctx: GeneratorContext, target: KanaItem): KanaWord[] {
  const seen = seenKana(ctx, target)
  return ctx.repo.kana.words.filter((word) => isReadable(word, seen))
}

/** 按假名分节的读音：すし → su · shi。 */
const readingHint = (repo: ContentRepo, surface: string) =>
  kanaUnits(surface)
    .map((unit) => {
      const kana = repo.kanaByChar.get(unit.text)
      return kana?.category === 'sokuon' ? '停一拍' : kana?.category === 'chouon' ? '拉长' : (kana?.romaji ?? '')
    })
    .join(' · ')

const introMeta = {
  id: 'kana_intro', module: 'kana', kind: 'kana_intro', labelZh: '认识新假名', stageLabelZh: '初见',
  minStage: 0, maxStage: 0, isHardEvidence: false, isExposure: true,
} as const

export const kanaIntro: ExerciseGenerator = {
  ...introMeta,
  generate(ctx) {
    const item = ctx.repo.kanaById.get(ctx.targetId)
    if (!item || ctx.used.has(`kana_intro:${item.char}`)) return null
    // 例词里的每个假名都必须已经见过；没有这样的词就不给例词。
    const samples = ctx.rng
      .shuffle(readableWords(ctx, item).filter((word) => containsKana(word, item.char) && word.surface !== item.char))
      .sort((a, b) => Number(b.usage_tier === 'top') - Number(a.usage_tier === 'top'))
    return {
      ...baseOf(introMeta, ctx, { promptZh: '先看一眼，有个印象就行', contentKey: item.char }),
      module: 'kana', kind: 'kana_intro',
      char: item.char,
      script: item.script,
      romajiLabel: romajiLabel(item),
      originKanji: item.origin_kanji,
      mnemonicZh: item.mnemonic_zh,
      pairChar: item.pair_char,
      showPairChar: item.script === 'katakana' && item.pair_char !== '',
      note: item.note,
      sampleWords: samples.slice(0, 3).map((word) => ({ surface: word.surface, meaningZh: word.meaning_zh, romaji: word.romaji })),
    }
  },
}

const choiceMeta = {
  id: 'kana_choice', module: 'kana', kind: 'kana_choice', labelZh: '看假名选读音', stageLabelZh: '刚学完',
  minStage: 1, maxStage: 2, isHardEvidence: false,
} as const

export const kanaChoice: ExerciseGenerator = {
  ...choiceMeta,
  generate(ctx) {
    const item = ctx.repo.kanaById.get(ctx.targetId)
    if (!item || ctx.used.has(`kana_choice:${item.char}`)) return null
    const wrong = takeDistinctSounds(distractorKana(ctx, item), 3).map(romajiLabel)
    // 刚学两个字时就只有两个选项，不拿没学过的凑数。
    if (wrong.length === 0) return null
    const { options, answerId } = buildOptions(ctx.rng, romajiLabel(item), wrong)
    return {
      ...baseOf(choiceMeta, ctx, { promptZh: '这个假名怎么读？', contentKey: item.char }),
      module: 'kana', kind: 'kana_choice', char: item.char, options, answerId,
    }
  },
}

/** 题干只说读音，不把字形印出来。 */
const huntPrompt = (item: KanaItem) => (hasReading(item) ? `找出所有读作 ${item.romaji} 的假名` : `找出所有表示「${romajiLabel(item)}」的符号`)

const huntMeta = {
  id: 'kana_font_hunt', module: 'kana', kind: 'kana_font_hunt', labelZh: '招牌找字', stageLabelZh: '刚学完',
  minStage: 1, maxStage: 2, isHardEvidence: false,
} as const

export const kanaFontHunt: ExerciseGenerator = {
  ...huntMeta,
  generate(ctx) {
    const { repo, rng } = ctx
    const item = repo.kanaById.get(ctx.targetId)
    if (!item || ctx.used.has(`kana_font_hunt:${item.char}`)) return null
    const others = distractorKana(ctx, item).slice(0, 9)
    if (others.length === 0) return null
    const targetCount = 3 + rng.int(2)
    const targetFonts = rng.shuffle(FONTS)
    const cells = rng
      .shuffle(
        Array.from({ length: 12 }, (_, i) =>
          i < targetCount
            ? { char: item.char, font: targetFonts[i], isTarget: true }
            : { char: others[(i - targetCount) % others.length].char, font: FONTS[i % FONTS.length], isTarget: false },
        ),
      )
      .map((cell, index) => ({ index, ...cell }))
    return {
      ...baseOf(huntMeta, ctx, { promptZh: huntPrompt(item), contentKey: item.char }),
      module: 'kana', kind: 'kana_font_hunt',
      targetRomaji: romajiLabel(item),
      audioText: hasReading(item) ? item.char : '',
      targetChar: item.char,
      romajiLabel: romajiLabel(item),
      cells,
      targetIndexes: cells.filter((cell) => cell.isTarget).map((cell) => cell.index),
    }
  },
}

function duelPrompt(item: KanaItem, entry: KanaConfusable): string {
  if (item.category === 'chouon') return '哪个是「前一个音拉长」的符号？'
  if (item.category === 'sokuon') return '哪个不发音、只停一拍？'
  return entry.script === 'kanji_lookalike' ? `哪个是假名 ${item.romaji}，不是汉字或符号？` : `哪个读 ${item.romaji}？`
}

const duelMeta = {
  id: 'kana_confusable_duel', module: 'kana', kind: 'kana_confusable_duel', labelZh: '易混快打', stageLabelZh: '认熟之后',
  minStage: 2, maxStage: 4, isHardEvidence: false,
} as const

export const kanaConfusableDuel: ExerciseGenerator = {
  ...duelMeta,
  generate(ctx) {
    const { repo, rng } = ctx
    const item = repo.kanaById.get(ctx.targetId)
    if (!item) return null
    // 对手里的假名也必须见过；形近的汉字、符号本来就认识。
    const seen = seenKana(ctx, item)
    const canFace = (member: string) => ctx.allowLocked || kanaUnits(member).every((unit) => seen.has(unit.text))
    const entries = (repo.confusablesByChar.get(item.char) ?? []).filter((entry) => entry.members.some((member) => member !== item.char && canFace(member)))
    // contentKey 要区分「同一对、考的是另一个字」，所以先换算成带目标字的键。
    const keyOf = (entry: KanaConfusable) => `${entry.id}:${item.char}`
    const pinned = entries.find((entry) => entry.id === ctx.pin)
    const entry = pinned ?? pickUnused(ctx, 'kana_confusable_duel', entries, keyOf)
    const rival = entry && rng.pick(entry.members.filter((member) => member !== item.char && canFace(member)))
    if (!entry || !rival) return null
    const { options, answerId } = buildOptions(rng, item.char, [rival])
    return {
      ...baseOf(duelMeta, ctx, { promptZh: duelPrompt(item, entry), contentKey: keyOf(entry) }),
      module: 'kana', kind: 'kana_confusable_duel',
      confusableId: entry.id,
      members: entry.members,
      options,
      answerId,
      timeLimitMs: DUEL_TIME_LIMIT_MS,
      tipZh: entry.distinguish_tip_zh,
      contrastExamples: entry.contrast_examples.map((example) => {
        const [surface = '', meaningZh = ''] = example.split('＝')
        return { surface, meaningZh }
      }),
      isKanjiLookalike: entry.script === 'kanji_lookalike',
    }
  },
}

const fillMeta = {
  id: 'kana_word_fill', module: 'kana', kind: 'kana_word_fill', labelZh: '补全单词', stageLabelZh: '认熟之后',
  minStage: 2, maxStage: 3, isHardEvidence: false,
} as const

export const kanaWordFill: ExerciseGenerator = {
  ...fillMeta,
  generate(ctx) {
    const { repo, rng } = ctx
    const item = repo.kanaById.get(ctx.targetId)
    if (!item) return null
    // 带汉字的词一律不用：考的是假名，不是汉字读音。
    const words = readableWords(ctx, item).filter((word) => containsKana(word, item.char) && word.surface.length > item.char.length)
    const word = pickUnused(ctx, 'kana_word_fill', words, (entry) => entry.id)
    if (!word) return null
    const spots = unitsOf(word).filter((unit) => unit.text === item.char)
    const spot = rng.pick(spots)
    if (!spot) return null
    const before = word.surface.slice(0, spot.start)
    const after = word.surface.slice(spot.start + item.char.length)
    const wrong = takeDistinctSounds(
      distractorKana(ctx, item).filter((other) => !repo.surfaces.has(before + other.char + after)),
      3,
    ).map((other) => other.char)
    if (wrong.length === 0) return null
    const { options, answerId } = buildOptions(rng, item.char, wrong)
    return {
      ...baseOf(fillMeta, ctx, { promptZh: `${word.meaning_zh} = ${before}□${after}`, contentKey: word.id }),
      module: 'kana', kind: 'kana_word_fill',
      wordId: word.id,
      surface: word.surface,
      meaningZh: word.meaning_zh,
      wordType: word.word_type,
      cells: [
        { text: before, isBlank: false },
        { text: item.char, isBlank: true },
        { text: after, isBlank: false },
      ].filter((cell) => cell.text !== ''),
      options,
      answerId,
      answerChar: item.char,
      readingHint: readingHint(repo, word.surface),
      audioText: word.surface,
      romaji: word.romaji,
    }
  },
}

const inputMeta = {
  id: 'kana_romaji_input', module: 'kana', kind: 'kana_romaji_input', labelZh: '自己拼读音', stageLabelZh: '主动回想',
  minStage: 3, maxStage: 4, isHardEvidence: true,
} as const

export const kanaRomajiInput: ExerciseGenerator = {
  ...inputMeta,
  generate(ctx) {
    const item = ctx.repo.kanaById.get(ctx.targetId)
    // ー 和 っ 没有自己的读音，由连词拼读来检验。
    if (!item || !hasReading(item) || ctx.used.has(`kana_romaji_input:${item.char}`)) return null
    const wrong = takeDistinctSounds(distractorKana(ctx, item, true).filter(hasReading), 11).map((other) => other.romaji)
    if (wrong.length < 11) return null
    return {
      ...baseOf(inputMeta, ctx, { promptZh: '写出它的读音（点拼块或直接打字）', contentKey: item.char }),
      module: 'kana', kind: 'kana_romaji_input',
      char: item.char,
      romaji: item.romaji,
      acceptedRomaji: item.accepted_romaji,
      tiles: ctx.rng.shuffle([item.romaji, ...wrong]),
      targetRtMs: RECALL_TARGET_MS,
    }
  },
}

type SprintWord = KanaWordSprintExercise['words'][number]

/** 一个要连读的词，附上长度最接近的几个读音作干扰。 */
function sprintWord(repo: ContentRepo, rng: Rng, word: KanaWord, pool: readonly KanaWord[]): SprintWord {
  const units = unitsOf(word)
  const near = pool
    .filter((other) => !isWordRomajiAccepted(other.romaji, word.romaji))
    .sort((a, b) => Math.abs(a.surface.length - word.surface.length) - Math.abs(b.surface.length - word.surface.length))
  const { options, answerId } = buildOptions(rng, word.romaji, [...new Set(near.map((other) => other.romaji))].slice(0, 3))
  return {
    wordId: word.id,
    surface: word.surface,
    romaji: word.romaji,
    meaningZh: word.meaning_zh,
    itemIds: [...new Set(units.flatMap((unit) => {
      const kana = repo.kanaByChar.get(unit.text)
      return kana && isTaughtKana(kana) ? [kana.id] : []
    }))],
    charCount: units.length,
    options,
    answerId,
  }
}

const sprintMeta = {
  id: 'kana_word_sprint', module: 'kana', kind: 'kana_word_sprint', labelZh: '连读冲刺', stageLabelZh: '提速',
  minStage: 3, maxStage: 4, isHardEvidence: true,
} as const

export const kanaWordSprint: ExerciseGenerator = {
  ...sprintMeta,
  generate(ctx) {
    const { repo, rng } = ctx
    const item = repo.kanaById.get(ctx.targetId)
    if (!item) return null
    const pool = readableWords(ctx, item).filter((word) => unitsOf(word).length >= 2)
    const usedWords = new Set([...ctx.used].filter((key) => key.startsWith('kana_word_sprint:')).flatMap((key) => key.slice(17).split('+')))
    const rank = (word: KanaWord) =>
      (usedWords.has(word.id) ? 0 : 8) + (word.group_id === item.group_id ? 4 : 0) + (word.usage_tier === 'top' ? 2 : 0)
    const ranked = rng.shuffle(pool).sort((a, b) => rank(b) - rank(a))
    const first = ranked.find((word) => containsKana(word, item.char))
    if (!first) return null
    const chosen = [first]
    for (const word of ranked) {
      if (chosen.length === SPRINT_WORDS) break
      const sameScript = repo.groupById.get(word.group_id)?.script === item.script
      if (sameScript && !chosen.some((other) => isWordRomajiAccepted(other.romaji, word.romaji))) chosen.push(word)
    }
    const contentKey = chosen.map((word) => word.id).join('+')
    if (chosen.length < SPRINT_WORDS || ctx.used.has(`kana_word_sprint:${contentKey}`)) return null
    const words = chosen.map((word) => sprintWord(repo, rng, word, ranked))
    return {
      ...baseOf(sprintMeta, ctx, {
        promptZh: '连着读 4 个词，越快越好',
        contentKey,
        itemIds: [...new Set([item.id, ...words.flatMap((word) => word.itemIds)])],
      }),
      module: 'kana', kind: 'kana_word_sprint',
      words,
      charCount: words.reduce((sum, word) => sum + word.charCount, 0),
      targetMsPerChar: SPRINT_MS_PER_CHAR,
    }
  },
}

/** 考试用：一题只读一个词。 */
export function buildSingleWordSprint(ctx: GeneratorContext, word: KanaWord, pool: readonly KanaWord[]): KanaWordSprintExercise {
  const entry = sprintWord(ctx.repo, ctx.rng, word, ctx.rng.shuffle(pool))
  return {
    ...baseOf(sprintMeta, ctx, { promptZh: '这个词怎么读？', contentKey: word.id, itemIds: entry.itemIds }),
    module: 'kana', kind: 'kana_word_sprint',
    words: [entry],
    charCount: entry.charCount,
    targetMsPerChar: SPRINT_MS_PER_CHAR,
  }
}

// ---------------------------------------------------------------- 整词认读

/** 词太长就成了绕口令，超过的往后排。 */
const READ_EASY_UNITS = 5
const READ_WRONG_OPTIONS = 3

/** 按假名逐个拼出读音：っ 把后一个辅音写两遍，ー 把前一个元音写两遍。 */
function joinReading(kana: readonly KanaItem[]): string {
  return kana.reduce((text, item, index) => {
    if (item.category === 'sokuon') return text + (kana[index + 1]?.romaji[0] ?? '')
    if (item.category === 'chouon') return text + (/[aeiou]$/.exec(text)?.[0] ?? '')
    return text + item.romaji
  }, '')
}

const wordMeta = {
  id: 'kana_word_read', module: 'kana', kind: 'kana_word_read', labelZh: '整词认读', stageLabelZh: '放进词里认',
  minStage: 2, maxStage: 4, isHardEvidence: false,
} as const

/** 一个词考两三个假名。错误选项都只读错其中一个，所以答错时知道该补哪个。 */
export const kanaWordRead: ExerciseGenerator = {
  ...wordMeta,
  generate(ctx) {
    const { repo, rng, prefer, avoid } = ctx
    const item = repo.kanaById.get(ctx.targetId)
    if (!item) return null
    const gain = (word: KanaWord) => {
      const chars = new Set(unitsOf(word).map((unit) => unit.text))
      let score = (word.usage_tier === 'top' ? 0.5 : 0) - Math.max(0, unitsOf(word).length - READ_EASY_UNITS) * 2
      for (const char of chars) if (char !== item.char) score += Number(prefer?.has(char) ?? false) - Number(avoid?.has(char) ?? false) * 1.2
      return score
    }
    const words = rng
      .shuffle(readableWords(ctx, item))
      .filter((word) => unitsOf(word).length >= 2 && containsKana(word, item.char) && !ctx.used.has(`kana_word_read:${word.id}`))
      .map((word) => ({ word, score: gain(word) }))
      .sort((a, b) => b.score - a.score)
    for (const { word } of words) {
      const kana = unitsOf(word).flatMap((unit) => repo.kanaByChar.get(unit.text) ?? [])
      // 词尾的 っ 后面没有音可以停，读音里看不出来。
      if (kana.at(-1)?.category === 'sokuon') continue
      const answer = joinReading(kana)
      // 读音和拼写对不上的（わたしは 读 wa）不拿来考。
      if (!isWordRomajiAccepted(answer, word.romaji)) continue
      const wrong = misreadings(ctx, kana, answer)
      if (wrong.length < 2) continue
      const { options, answerId } = buildOptions(rng, answer, wrong.map((entry) => entry.text))
      return {
        ...baseOf(wordMeta, ctx, {
          promptZh: '这个词怎么读？',
          contentKey: word.id,
          itemIds: [...new Set([item.id, ...kana.filter(isTaughtKana).map((entry) => entry.id)])],
        }),
        module: 'kana', kind: 'kana_word_read',
        wordId: word.id,
        surface: word.surface,
        romaji: answer,
        meaningZh: word.meaning_zh,
        options,
        answerId,
        wrongItemIds: Object.fromEntries(options.flatMap((option) => {
          const entry = wrong.find((candidate) => candidate.text === option.text)
          return entry ? [[option.id, [entry.itemId]]] : []
        })),
      }
    }
    return null
  },
}

/** 每次只换掉一个假名的读音，尽量让不同的假名轮流当陷阱；目标字一定有份。 */
function misreadings(ctx: GeneratorContext, kana: readonly KanaItem[], answer: string): { text: string; itemId: string }[] {
  const wrong: { text: string; itemId: string }[] = []
  const taken = new Set([normalizeRomaji(answer)])
  const order = [...ctx.rng.shuffle(kana.map((_, index) => index))].sort((a, b) => Number(kana[b].id === ctx.targetId) - Number(kana[a].id === ctx.targetId))
  const swaps = new Map(order.map((at) => [at, hasReading(kana[at]) ? distractorKana(ctx, kana[at]).filter(hasReading) : []]))
  for (let round = 0; round < READ_WRONG_OPTIONS; round += 1)
    for (const at of order) {
      if (wrong.length === READ_WRONG_OPTIONS) return wrong
      const candidates = hasReading(kana[at])
        ? (swaps.get(at) ?? []).map((other) => joinReading(kana.map((entry, index) => (index === at ? other : entry))))
        // っ、ー 的陷阱是「没看见它」。
        : [joinReading(kana.filter((_, index) => index !== at))]
      const text = candidates.find((candidate) => !taken.has(normalizeRomaji(candidate)))
      if (!text) continue
      taken.add(normalizeRomaji(text))
      wrong.push({ text, itemId: kana[at].id })
    }
  return wrong
}

// ---------------------------------------------------------------- 课末小读

const MINI_READ_LINES = 4
const MINI_READ_MIN_LINES = 2
const MINI_SENTENCE_MAX = 14

const miniMeta = {
  id: 'kana_mini_read', module: 'kana', kind: 'kana_mini_read', labelZh: '当天用上', stageLabelZh: '读真句子',
  minStage: 0, maxStage: 4, isHardEvidence: false, isExposure: true,
} as const

/** 素材只取词表和词汇例句；骨架例句有留给考试的，不在这里提前露面。 */
export const kanaMiniRead: ExerciseGenerator = {
  ...miniMeta,
  generate(ctx) {
    const { repo, rng, prefer = new Set<string>() } = ctx
    const target = repo.kanaById.get(ctx.targetId)
    if (!target) return null
    const seen = seenKana(ctx, target)
    const shown = new Set([...ctx.used].filter((key) => key.startsWith('kana_mini_read:')).flatMap((key) => key.slice(15).split('+')))
    const pins = ctx.pin?.split('+') ?? []
    const lines = [
      ...repo.vocab.items.filter((item) => item.example_ja.length <= MINI_SENTENCE_MAX).map((item) => ({ id: item.id, ja: item.example_ja, zh: item.example_zh, weight: 1.5 })),
      ...repo.kana.words.filter((word) => word.surface.length >= 2).map((word) => ({ id: word.id, ja: word.surface, zh: word.meaning_zh, weight: (word.word_type === 'kanji_kana' ? 0.6 : 0) + (word.usage_tier === 'top' ? 0.3 : 0) })),
    ].flatMap((line) => {
      const units = [...new Set(kanaUnits(line.ja).map((unit) => unit.text))]
      return units.length > 0 && !shown.has(line.id) && units.every((unit) => seen.has(unit)) ? [{ ...line, units }] : []
    })
    const pool = rng.shuffle(lines)
    const picked = pins.flatMap((surface) => pool.find((line) => line.ja === surface) ?? [])
    const covered = new Set(picked.flatMap((line) => line.units))
    while (picked.length < MINI_READ_LINES) {
      const score = (line: (typeof pool)[number]) => line.units.filter((unit) => prefer.has(unit) && !covered.has(unit)).length * 2 + line.units.filter((unit) => prefer.has(unit)).length * 0.5 + line.weight
      const next = pool
        .filter((line) => !picked.some((other) => other.ja.includes(line.ja) || line.ja.includes(other.ja)) && (prefer.size === 0 || line.units.some((unit) => prefer.has(unit))))
        .reduce<(typeof pool)[number] | null>((best, line) => (!best || score(line) > score(best) ? line : best), null)
      if (!next) break
      picked.push(next)
      next.units.forEach((unit) => covered.add(unit))
    }
    if (picked.length < MINI_READ_MIN_LINES) return null
    // 短的在前，越读越长。
    if (pins.length === 0) picked.sort((a, b) => a.ja.length - b.ja.length)
    return {
      ...baseOf(miniMeta, ctx, {
        promptZh: '先自己读，再点开对意思',
        contentKey: picked.map((line) => line.id).join('+'),
        itemIds: [...covered].flatMap((char) => { const kana = repo.kanaByChar.get(char); return kana && isTaughtKana(kana) ? [kana.id] : [] }),
      }),
      module: 'kana', kind: 'kana_mini_read',
      lines: picked.map(({ id, ja, zh }) => ({ id, ja, zh })),
      newChars: ctx.stage === 0 ? [...prefer] : [],
    }
  },
}

/** 按难度先后排好的 9 种假名题型。 */
export const kanaGenerators: ExerciseGenerator[] = [
  kanaIntro, kanaChoice, kanaFontHunt, kanaConfusableDuel, kanaWordFill, kanaRomajiInput, kanaWordSprint, kanaWordRead, kanaMiniRead,
]

export const EGG_FROM_KANA_ORDER = 3

/** 今日真日文小彩蛋：只用已经认识的假名就能看懂的真实词。h03 之前返回 null。 */
export function buildRealJapaneseEgg(repo: ContentRepo, kanaOrder: number, rng: Rng, seen?: ReadonlySet<string>): RealJapaneseEgg | null {
  if (kanaOrder < EGG_FROM_KANA_ORDER) return null
  const pool = repo.kana.words.filter((word) => {
    const order = repo.groupOrder(word.group_id)
    return order <= kanaOrder && order >= kanaOrder - 3 && word.usage_tier === 'top' && word.surface.length >= 2 && (!seen || unitsOf(word).every((unit) => seen.has(unit.text)))
  })
  const word = rng.pick(pool)
  if (!word) return null
  return {
    titleZh: '今日真日文小彩蛋',
    wordId: word.id,
    surface: word.surface,
    meaningZh: word.meaning_zh,
    noteZh:
      word.word_type === 'kanji_kana'
        ? '汉字你本来就认识，后面的假名你也学过了，这就是日本人每天在写的样子。'
        : '这几个假名你都学过了，现在能直接看懂一个真实的日文词。',
  }
}
