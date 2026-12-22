import type { KanaConfusable, KanaItem, KanaWord } from '../../../generated/content/types.ts'
import { romajiLabel, type ContentRepo } from '../contentRepo.ts'
import type { Rng } from '../rng.ts'
import { isWordRomajiAccepted, kanaUnits } from '../text.ts'
import type { ExerciseGenerator, GeneratorContext, RealJapaneseEgg, SignFontStyle } from '../types.ts'
import { baseOf, buildOptions, pickUnused } from './shared.ts'

const FONTS: SignFontStyle[] = ['gothic', 'mincho', 'rounded', 'handwritten']
const DUEL_TIME_LIMIT_MS = 4000
const RECALL_TARGET_MS = 1500
const SPRINT_WORDS = 4
const SPRINT_MS_PER_CHAR = 500

const sameSound = (a: KanaItem, b: KanaItem) => a.accepted_romaji.some((romaji) => b.accepted_romaji.includes(romaji))
const hasReading = (item: KanaItem) => item.category !== 'chouon' && item.category !== 'sokuon'

/** 干扰假名：先易混，再同组，最后同一套假名里学过的，再不够才用没学过的。都不和目标同音。 */
function distractorKana(ctx: GeneratorContext, target: KanaItem): KanaItem[] {
  const { repo, rng } = ctx
  const confusable = (repo.confusablesByChar.get(target.char) ?? []).flatMap((entry) => entry.members.flatMap((member) => repo.kanaByChar.get(member) ?? []))
  const group = repo.coreKanaByGroup.get(target.group_id) ?? []
  const script = (repo.kanaByScript.get(target.script) ?? []).filter((item) => item.tier === 'core')
  const learned = script.filter((item) => repo.groupOrder(item.group_id) <= ctx.maxKanaOrder)
  const ordered = [confusable, group, learned, script].flatMap((items) => rng.shuffle(items))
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

const containsKana = (word: KanaWord, char: string) => kanaUnits(word.surface).some((unit) => unit.text === char)

function wordsUpTo(ctx: GeneratorContext, target: KanaItem): KanaWord[] {
  const limit = Math.max(ctx.maxKanaOrder, ctx.repo.groupOrder(target.group_id))
  return ctx.repo.kana.words.filter((word) => ctx.repo.groupOrder(word.group_id) <= limit)
}

const introMeta = {
  id: 'kana_intro', module: 'kana', kind: 'kana_intro', labelZh: '认识新假名', stageLabelZh: '初见',
  minStage: 0, maxStage: 0, isHardEvidence: false, isExposure: true,
} as const

export const kanaIntro: ExerciseGenerator = {
  ...introMeta,
  generate(ctx) {
    const item = ctx.repo.kanaById.get(ctx.targetId)
    if (!item || ctx.used.has(`kana_intro:${item.char}`)) return null
    const groupWords = ctx.repo.wordsByGroup.get(item.group_id) ?? []
    const own = groupWords.filter((word) => containsKana(word, item.char))
    const words = [...ctx.rng.shuffle(own), ...groupWords.filter((word) => !own.includes(word))]
    const samples = [...words.filter((word) => word.word_type !== 'kanji_kana'), ...words.filter((word) => word.word_type === 'kanji_kana')]
    const relevant = samples.filter((word) => own.includes(word))
    return {
      ...baseOf(introMeta, ctx, { promptZh: '先看一眼，有个印象就行', contentKey: item.char }),
      module: 'kana', kind: 'kana_intro',
      char: item.char,
      script: item.script,
      romajiLabel: romajiLabel(item),
      originKanji: item.origin_kanji,
      mnemonicZh: item.mnemonic_zh,
      pairChar: item.pair_char,
      note: item.note,
      sampleWords: (relevant.length > 0 ? relevant : samples).slice(0, 3).map((word) => ({
        surface: word.surface,
        meaningZh: word.meaning_zh,
        romaji: word.word_type === 'kanji_kana' ? '' : word.romaji,
      })),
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
    if (wrong.length < 3) return null
    const { options, answerId } = buildOptions(ctx.rng, romajiLabel(item), wrong)
    return {
      ...baseOf(choiceMeta, ctx, { promptZh: '这个假名怎么读？', contentKey: item.char }),
      module: 'kana', kind: 'kana_choice', char: item.char, options, answerId,
    }
  },
}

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
    if (others.length < 4) return null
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
      ...baseOf(huntMeta, ctx, { promptZh: `找出所有的「${item.char}」`, contentKey: item.char }),
      module: 'kana', kind: 'kana_font_hunt',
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
    const entries = (repo.confusablesByChar.get(item.char) ?? []).filter(
      (entry) => ctx.allowLocked || repo.groupOrder(entry.unlock_group_id) <= ctx.maxKanaOrder,
    )
    // contentKey 要区分「同一对、考的是另一个字」，所以先换算成带目标字的键。
    const keyOf = (entry: KanaConfusable) => `${entry.id}:${item.char}`
    const pinned = entries.find((entry) => entry.id === ctx.pin)
    const entry = pinned ?? pickUnused(ctx, 'kana_confusable_duel', entries, keyOf)
    const rival = entry && rng.pick(entry.members.filter((member) => member !== item.char))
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
    // 只从 kana_target_chars 里找空位，汉字永远不会被挖掉。
    const words = wordsUpTo(ctx, item).filter((word) => word.kana_target_chars.some((part) => kanaUnits(part).some((unit) => unit.text === item.char)))
    const multi = words.filter((word) => word.surface.length > item.char.length)
    const word = pickUnused(ctx, 'kana_word_fill', multi, (entry) => entry.id)
    if (!word) return null
    const spots = kanaUnits(word.surface).filter((unit) => unit.text === item.char)
    const spot = rng.pick(spots)
    if (!spot) return null
    const before = word.surface.slice(0, spot.start)
    const after = word.surface.slice(spot.start + item.char.length)
    const wrong = takeDistinctSounds(
      distractorKana(ctx, item).filter((other) => !repo.surfaces.has(before + other.char + after)),
      3,
    ).map((other) => other.char)
    if (wrong.length < 3) return null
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
      romaji: word.word_type === 'kanji_kana' ? '' : word.romaji,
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
    const wrong = takeDistinctSounds(distractorKana(ctx, item).filter(hasReading), 11).map((other) => other.romaji)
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
    const pool = wordsUpTo(ctx, item).filter((word) => word.word_type !== 'kanji_kana' && kanaUnits(word.surface).length >= 2)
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
    const words = chosen.map((word) => {
      const units = kanaUnits(word.surface)
      const near = ranked
        .filter((other) => !isWordRomajiAccepted(other.romaji, word.romaji))
        .sort((a, b) => Math.abs(a.surface.length - word.surface.length) - Math.abs(b.surface.length - word.surface.length))
      const wrong = [...new Set(near.map((other) => other.romaji))].slice(0, 3)
      return {
        wordId: word.id,
        surface: word.surface,
        romaji: word.romaji,
        meaningZh: word.meaning_zh,
        itemIds: [...new Set(units.flatMap((unit) => {
          const kana = repo.kanaByChar.get(unit.text)
          return kana?.tier === 'core' ? [kana.id] : []
        }))],
        charCount: units.length,
        ...(({ options, answerId }) => ({ options, answerId }))(buildOptions(rng, word.romaji, wrong)),
      }
    })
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

/** 按难度先后排好的 7 种假名题型。 */
export const kanaGenerators: ExerciseGenerator[] = [
  kanaIntro, kanaChoice, kanaFontHunt, kanaConfusableDuel, kanaWordFill, kanaRomajiInput, kanaWordSprint,
]

export const EGG_FROM_KANA_ORDER = 3

/** 今日真日文小彩蛋：只用已经认识的假名就能看懂的真实词。h03 之前返回 null。 */
export function buildRealJapaneseEgg(repo: ContentRepo, kanaOrder: number, rng: Rng): RealJapaneseEgg | null {
  if (kanaOrder < EGG_FROM_KANA_ORDER) return null
  const pool = repo.kana.words.filter((word) => {
    const order = repo.groupOrder(word.group_id)
    return order <= kanaOrder && order >= kanaOrder - 3 && word.usage_tier === 'top' && word.surface.length >= 2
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
