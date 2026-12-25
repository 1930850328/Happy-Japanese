#!/usr/bin/env node
/**
 * 学习引擎的自动化测试，纯 Node 运行：
 *   node --test scripts/test-study-engine.mjs
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { engineFiles, loadStudyEngine } from './load-study-engine.mjs'

const engine = await loadStudyEngine()
const {
  contentRepo: repo, defaultRegistry: registry, PRESETS, getPreset, createRegistry, createRng,
  buildSessionPlan, applyExerciseResult, computeDashboardStats, toExerciseResult, completeSession,
  createInitialProgress, createItemProgress, stageOf, judgeEvidence, levelOf,
  LocalStorageProgressRepository, createMemoryStore, parseProgress, PROGRESS_STORAGE_KEY,
  isKanaRomajiAccepted, isWordRomajiAccepted, buildRealJapaneseEgg,
  curriculumOf, nextLesson, suggestedExam, isLessonDone, hasMet, applyAnswer, retryDistance, isKanaLit, parkForWarmup, gentleRestTip, recordBaseline, dayKey, startOfDay,
  vocabTierOf, EXAMS, EXAM_IDS, EXAM_RESERVED_PASSAGE_IDS, BASELINE_SENTENCE_IDS, SHOWCASE_FALSE_FRIENDS, toExamResult, evaluateExamResult, applyExamOutcome,
  exportProgressJson, importProgressJson,
} = engine

const DAY = 86_400_000
/** 当地上午 10 点：跨天测试不受机器时区影响。 */
const NOW = new Date(2027, 0, 15, 10).getTime()
const HOUR = 3_600_000
/** 往后数 n 个自然日的上午 10 点。 */
const onDay = (n) => startOfDay(NOW, n) + 10 * HOUR
const [balanced, sprint] = PRESETS
const fresh = () => createInitialProgress(NOW)
const plan = (options, progress = fresh(), preset = balanced, deps) => buildSessionPlan({ now: NOW, ...options }, progress, preset, deps)
const joined = (segments) => segments.map((segment) => segment.text).join('')
const kinds = (session) => session.exercises.map((exercise) => exercise.kind)
const kanaId = (char) => repo.kanaByChar.get(char).id

const ALL_KINDS = [
  'kana_intro', 'kana_choice', 'kana_font_hunt', 'kana_confusable_duel', 'kana_word_fill', 'kana_romaji_input', 'kana_word_sprint', 'kana_word_read', 'kana_mini_read',
  'skeleton_contrast', 'skeleton_trap_judge', 'skeleton_evidence',
  'vocab_hiragana_recall', 'vocab_katakana_decode', 'vocab_false_friend_trap',
  'reading_guided', 'reading_spot_check',
]

/** 直接调用某个生成器。 */
function generate(id, targetId, extra = {}) {
  return registry.get(id).generate({
    repo, rng: createRng(`${id}:${targetId}:${extra.seed ?? ''}`), targetId, stage: 1, maxKanaOrder: 22, allowLocked: true, used: new Set(), ...extra,
  })
}

/** 造一份「这些项都在某个等级」的进度。 */
function withLevel(ids, level, patch = {}) {
  const progress = fresh()
  for (const id of ids)
    progress.items[id] = {
      ...createItemProgress(id, repo.moduleById.get(id)), level, seenCount: 5, correctCount: 5, streak: 3,
      distinctDays: [-16, -5, -1].slice(0, { seen_today: 1, next_day: 2, solid: 3 }[level] ?? 0).map((n) => dayKey(onDay(n))),
      lastSeenAt: NOW - DAY, nextDueAt: NOW + 5 * DAY, ...patch,
    }
  return progress
}

const charOf = (id) => repo.kanaById.get(id).char
const mainKanaIds = () => curriculumOf().filter((lesson) => ['hiragana', 'katakana'].includes(lesson.track)).flatMap((lesson) => lesson.itemIds)
/** 在一份进度上补成「假名主体都学完了」，假名自己不到期。 */
const kanaDone = (progress) => ({ ...progress, items: { ...withLevel(mainKanaIds(), 'solid').items, ...progress.items } })

/** 把一节课做完：answer(exercise) 返回对错；出关答错会按引擎的规则重考。 */
function study(progress, session, now, answer = () => true) {
  let plan = session
  let state = progress
  for (let index = 0; index < plan.exercises.length; index += 1) {
    const exercise = plan.exercises[index]
    const correct = exercise.isExposure || answer(exercise)
    now += 5000
    state = applyExerciseResult(state, toExerciseResult(exercise, { correct, answeredAt: now, rtMs: 900 }))
    const checked = applyAnswer(plan, exercise.id, correct)
    plan = checked.plan
    state = parkForWarmup(state, checked.parkedItemIds)
  }
  return { plan, now, progress: completeSession(state, { seconds: 300, now, step: session.step }) }
}
const unitsOf = (text) => text.match(/[ぁ-ゖァ-ヺー][ゃゅょぁぃぅぇぉャュョァィゥェォ]?/g) ?? []
const phases = (session) => session.exercises.map((exercise) => exercise.phase)
const inPhase = (session, phase) => session.exercises.filter((exercise) => exercise.phase === phase)

/** 每道题都要满足的不变量。 */
function checkExercise(exercise) {
  const where = `${exercise.kind} ${exercise.contentKey}`
  const generator = registry.get(exercise.generatorId)
  assert.equal(exercise.isHardEvidence, generator.isHardEvidence, where)
  assert.ok(exercise.promptZh && exercise.labelZh && exercise.stageLabelZh, where)
  assert.ok(exercise.itemIds.length > 0 && exercise.itemIds.every((id) => repo.moduleById.get(id) === exercise.module), `${where}: itemIds`)
  for (const group of [exercise, ...(exercise.words ?? [])]) {
    if (!group.options) continue
    const texts = group.options.map((option) => option.text)
    assert.equal(new Set(texts).size, texts.length, `${where}: 选项重复 ${texts}`)
    assert.equal(group.options.filter((option) => option.id === group.answerId).length, 1, `${where}: 答案不在选项里`)
  }
  assert.ok(['warmup', 'learn', 'drill', 'checkout', 'read', 'exam'].includes(exercise.phase), where)
  if (exercise.meaningStep) {
    const { options, correctIndex, promptZh } = exercise.meaningStep
    assert.ok(promptZh && [2, 3].includes(options.length) && new Set(options).size === options.length && options[correctIndex], where)
  }
  if (exercise.targetSegmentIndexes) {
    assert.equal(joined(exercise.segments), exercise.ja, where)
    assert.equal(exercise.segments[0].start, 0, where)
    exercise.targetSegmentIndexes.forEach((index, i) => i && assert.equal(index, exercise.targetSegmentIndexes[i - 1] + 1, `${where}: 片段不连续`))
    assert.ok(judgeEvidence(exercise, exercise.targetSegmentIndexes.filter((index) => exercise.segments[index].clickable)), where)
    assert.ok(exercise.segments.some((segment) => segment.clickable && !exercise.targetSegmentIndexes.includes(segment.index)) || exercise.kind !== 'reading_spot_check', where)
  }
}

test('引擎是纯 TypeScript：不引入 React，不直接碰浏览器全局', async () => {
  assert.equal(typeof globalThis.document, 'undefined')
  for (const file of await engineFiles()) {
    const source = await readFile(file, 'utf8')
    assert.doesNotMatch(source, /from ['"]react|\.tsx['"]|\bdocument\.|\bwindow\.|\bnavigator\./, file)
    for (const [, specifier] of source.matchAll(/from ['"]([^'"]+)['"]/g)) assert.match(specifier, /^\.{1,2}\//, `${file} 引入了外部包 ${specifier}`)
  }
})

test('内容索引齐全', () => {
  assert.equal(repo.groupById.size, 22)
  assert.equal(repo.pointsByGroup.size, 10)
  assert.equal(repo.vocabByBatch.size, 10)
  assert.equal(repo.passagesByLevel.size, 4)
  assert.equal(repo.passagesByGenre.size, 6)
  assert.equal(repo.regularPassages.length, 67)
  // 常用假名，加上虽然少见但属于 46 个基础字的 ヲ。
  assert.equal(repo.moduleIds.kana.length, repo.meta.kana_by_tier.core + 1)
  assert.ok(repo.moduleIds.kana.includes(repo.kanaByChar.get('ヲ').id))
  assert.equal(repo.kanaByScript.size, 2)
  assert.equal([...repo.sentencesByPoint.values()].flat().length, repo.meta.counts.skeleton_sentences)
  assert.equal(repo.moduleById.size, repo.moduleIds.kana.length + repo.meta.counts.skeleton + repo.meta.counts.vocab + repo.meta.counts.reading)
})

test('注册表：恰好 17 个生成器，都有完整元数据，id 不能重复', () => {
  assert.deepEqual(registry.all.map((generator) => generator.kind), ALL_KINDS)
  for (const generator of registry.all) assert.ok(generator.labelZh && generator.stageLabelZh && generator.minStage <= generator.maxStage)
  assert.throws(() => createRegistry([registry.all[0], registry.all[0]]), /重复/)
})

test('方案：每个 id 都已注册，题量和复习上限合规', () => {
  assert.ok(PRESETS.length >= 2)
  for (const preset of PRESETS) {
    for (const [module, sequence] of Object.entries(preset.sequences)) {
      assert.equal(registry.forPreset(preset, module).length, sequence.length, `${preset.id}/${module}`)
      assert.ok(registry.forPreset(preset, module).some((generator) => generator.isHardEvidence), `${preset.id}/${module} 没有硬证据题，永远无法掌握`)
    }
    assert.ok(preset.sessionSize >= 8 && preset.sessionSize <= 12)
    assert.ok(preset.review.picked < preset.review.lesson && preset.review.lesson < preset.review.consolidation && preset.review.consolidation <= 30)
  }
  assert.equal(getPreset('不存在').id, 'balanced_ladder')
})

test('假名：每个 core 假名 × 9 种题型的结构都正确', () => {
  const missing = []
  for (const id of repo.moduleIds.kana) {
    const item = repo.kanaById.get(id)
    const own = repo.groupOrder(item.group_id)
    for (const generator of registry.byModule('kana')) {
      const exercise = generate(generator.id, id, { maxKanaOrder: own })
      if (!exercise) {
        missing.push(`${generator.id}:${item.char}`)
        continue
      }
      checkExercise(exercise)
      switch (exercise.kind) {
        case 'kana_intro':
          assert.ok(exercise.originKanji || item.origin_type === 'symbol', item.char)
          assert.ok(exercise.mnemonicZh, item.char)
          assert.equal(exercise.showPairChar, item.script === 'katakana' && item.pair_char !== '', item.char)
          assert.ok(exercise.sampleWords.every((word) => unitsOf(word.surface).includes(item.char) && !/\p{Script=Han}/u.test(word.surface)))
          break
        case 'kana_choice':
          assert.equal(exercise.options.length, 4)
          break
        case 'kana_font_hunt': {
          assert.equal(exercise.cells.length, 12)
          assert.ok([3, 4].includes(exercise.targetIndexes.length))
          // 不泄露字形：题干里没有目标字，只给读音。
          assert.ok(!exercise.promptZh.includes(item.char) && exercise.targetRomaji && exercise.promptZh.includes(exercise.targetRomaji))
          assert.equal(exercise.audioText, ['ー', 'っ', 'ッ'].includes(item.char) ? '' : item.char)
          assert.ok(exercise.cells.every((cell) => repo.groupOrder(repo.kanaByChar.get(cell.char).group_id) <= own), `${item.char} 混入没学过的字`)
          assert.equal(new Set(exercise.cells.map((cell) => cell.font)).size, 4)
          assert.deepEqual(exercise.cells.filter((cell) => cell.char === item.char).map((cell) => cell.index), exercise.targetIndexes)
          break
        }
        case 'kana_confusable_duel':
          assert.equal(exercise.options.length, 2)
          assert.ok(exercise.timeLimitMs > 0 && exercise.tipZh && exercise.contrastExamples.every((entry) => entry.surface && entry.meaningZh))
          break
        case 'kana_romaji_input':
          assert.equal(exercise.tiles.length, 12)
          assert.equal(new Set(exercise.tiles).size, 12)
          assert.equal(exercise.tiles.filter((tile) => exercise.acceptedRomaji.includes(tile)).length, 1, `${item.char} 只能有一个正确拼块`)
          break
        case 'kana_mini_read':
          assert.ok(exercise.lines.length >= 2 && exercise.lines.length <= 4)
          assert.ok(exercise.lines.every((line) => line.zh && unitsOf(line.ja).every((unit) => repo.groupOrder(repo.kanaByChar.get(unit).group_id) <= own)), `${item.char} 小读超纲`)
          break
        case 'kana_word_sprint':
          assert.equal(exercise.words.length, 4)
          assert.ok(exercise.targetMsPerChar <= 500 && exercise.itemIds.includes(id))
          for (const entry of exercise.words) {
            const word = repo.wordById.get(entry.wordId)
            assert.ok(['pure_kana', 'loanword', 'kana_native'].includes(word.word_type))
            assert.ok(repo.groupOrder(word.group_id) <= own, `${word.surface} 超纲`)
          }
          break
      }
    }
  }
  // ー、っ、ッ 没有独立读音，不出填音题；没有易混对的不出快打；
  // 内容表里到本组为止没有含它的词，就不出补词和连读（编排器会换别的题型）。其余都必须能出。
  const hasWord = (char) => repo.kana.words.some((word) => {
    const units = word.surface.match(/[ぁ-ゖァ-ヺー][ゃゅょぁぃぅぇぉャュョァィゥェォ]?/g) ?? []
    return units.includes(char) && units.length >= 2 && word.word_type !== 'kanji_kana' && units.every((unit) => repo.moduleById.has(repo.kanaByChar.get(unit)?.id)) &&
      repo.groupOrder(word.group_id) <= repo.groupOrder(repo.kanaByChar.get(char).group_id)
  })
  const unexplained = missing.filter((key) => {
    const [id, char] = key.split(':')
    if (id === 'kana_romaji_input') return !['ー', 'っ', 'ッ'].includes(char)
    if (id === 'kana_confusable_duel') return repo.confusablesByChar.has(char)
    if (id === 'kana_word_fill') return hasWord(char)
    if (id === 'kana_word_sprint' || id === 'kana_word_read') return hasWord(char)
    return true
  })
  assert.deepEqual(unexplained, [])
  for (const id of repo.moduleIds.kana)
    assert.ok(['kana_romaji_input', 'kana_word_sprint'].some((kind) => !missing.includes(`${kind}:${repo.kanaById.get(id).char}`)), `${id} 没有硬证据题，永远无法掌握`)
})

test('kana_word_fill：遍历全部可用的词，零汉字、必带读音提示、没有第二个正确答案', () => {
  const covered = new Set()
  for (const id of repo.moduleIds.kana) {
    const { char } = repo.kanaById.get(id)
    const used = new Set()
    for (;;) {
      const exercise = generate('kana_word_fill', id, { used })
      if (!exercise) break
      used.add(`kana_word_fill:${exercise.wordId}`)
      covered.add(exercise.wordId)
      const word = repo.wordById.get(exercise.wordId)
      const blank = exercise.cells.filter((cell) => cell.isBlank)
      assert.equal(blank.length, 1)
      assert.equal(blank[0].text, char)
      assert.ok(['pure_kana', 'loanword', 'kana_native'].includes(word.word_type) && !/\p{Script=Han}/u.test(word.surface), word.surface)
      assert.equal(exercise.audioText, word.surface)
      assert.equal(exercise.readingHint.split(' · ').filter(Boolean).length, unitsOf(word.surface).length, word.surface)
      assert.equal(exercise.cells.map((cell) => cell.text).join(''), word.surface)
      assert.ok(exercise.options.length >= 2 && exercise.options.length <= 4)
      for (const option of exercise.options) {
        if (option.id === exercise.answerId) continue
        const filled = exercise.cells.map((cell) => (cell.isBlank ? option.text : cell.text)).join('')
        assert.ok(!repo.surfaces.has(filled), `${word.surface}: 选 ${option.text} 也成词 ${filled}`)
      }
    }
  }
  assert.equal(generate('kana_word_fill', kanaId('す'), { pin: repo.kana.words.find((word) => word.surface === 'すし').id }).readingHint, 'su · shi')
  assert.ok(covered.size > 600, `只覆盖了 ${covered.size} 个词`)
})

test('易混快打：シ/ツ/ソ/ン 与 カ/力 都能出题', () => {
  for (const [a, b] of [['シ', 'ツ'], ['ソ', 'ン'], ['シ', 'ン'], ['ツ', 'ソ'], ['カ', '力']]) {
    const entry = repo.kana.confusables.find((item) => item.members.includes(a) && item.members.includes(b))
    const exercise = generate('kana_confusable_duel', kanaId(a), { pin: entry.id })
    assert.deepEqual(exercise.options.map((option) => option.text).sort(), [a, b].sort())
    assert.equal(exercise.isKanjiLookalike, b === '力')
  }
})

test('罗马音判定支持 si/shi 等拼法', () => {
  assert.ok(isKanaRomajiAccepted(' SI ', repo.kanaByChar.get('し').accepted_romaji))
  assert.ok(!isKanaRomajiAccepted('chi', repo.kanaByChar.get('し').accepted_romaji))
  for (const [input, romaji] of [['susi', 'sushi'], ['watashiwa', 'watashi wa'], ['ra-men', 'raamen'], ['tyotto', 'chotto'], ['matchi', 'macchi'], ['huku', 'fuku'], ['shuu', 'syuu']])
    assert.ok(isWordRomajiAccepted(input, romaji), `${input} = ${romaji}`)
  assert.ok(!isWordRomajiAccepted('suki', 'sushi'))
})

test('骨架：306 句证据片段拼回原句，目标片段恰好等于 evidence_span', () => {
  let trapCount = 0
  for (const sentence of repo.skeleton.sentences) {
    const exercise = generate('skeleton_evidence', sentence.skeleton_id, { pin: sentence.id })
    assert.equal(exercise.sentenceId, sentence.id)
    checkExercise(exercise)
    assert.equal(joined(exercise.segments), sentence.ja)
    assert.equal(joined(exercise.targetSegmentIndexes.map((index) => exercise.segments[index])), sentence.evidence_span)
    assert.equal(judgeEvidence(exercise, []), false)
    assert.equal(judgeEvidence(exercise, exercise.segments.map((segment) => segment.index).concat(999)), false)

    const trap = generate('skeleton_trap_judge', sentence.skeleton_id, { pin: sentence.id })
    if (trap?.sentenceId !== sentence.id) continue
    trapCount += 1
    checkExercise(trap)
    assert.ok(sentence.kanji_only_trap_zh)
    assert.notEqual(trap.trapId, trap.answerId)
    assert.equal(trap.options.find((option) => option.id === trap.answerId).text, sentence.zh)
  }
  // 有 2 句的误解和正解几乎一样，做不成二选一，主动放弃。
  assert.ok(trapCount >= repo.meta.skeleton_trap_sentences - 2, `汉字错觉题只有 ${trapCount} 句`)
})

test('最小证据：长片段中间也能精确切开；带汉字错觉的 131 句全部先判意思', () => {
  const cut = (ja) => {
    const sentence = repo.skeleton.sentences.find((item) => item.ja === ja)
    return generate('skeleton_evidence', sentence.skeleton_id, { pin: sentence.id })
  }
  assert.equal(cut('父は酒を飲まない。').segments.map((item) => item.text).join('|'), '父は|酒を|飲ま|ない|。')
  assert.equal(cut('兄が弟に殴られた。').segments.map((item) => item.text).join('|'), '兄が|弟に|殴|られ|た|。')
  const long = cut('明日は早く起きなければならない。')
  assert.equal(long.targetSegmentIndexes.length, 1, '一整串词尾只用点一下')

  let steps = 0
  for (const sentence of repo.skeleton.sentences) {
    const { meaningStep } = generate('skeleton_evidence', sentence.skeleton_id, { pin: sentence.id })
    if (sentence.kanji_only_trap_zh) assert.ok(meaningStep, `${sentence.id} 缺少意思判断`)
    if (meaningStep) steps += 1
    if (meaningStep?.promptZh === '这句话是什么意思？') assert.equal(meaningStep.options[meaningStep.correctIndex].replace(/[。！？]$/, ''), sentence.zh.replace(/[。！？]$/, ''))
  }
  assert.equal(repo.meta.skeleton_trap_sentences, 131)
  assert.ok(steps >= 280, `只有 ${steps} 句能先判意思`)
})

test('骨架第 3 句平时不露面，只在考试和隔 7 天复测时出现', () => {
  for (const point of repo.skeleton.points) {
    const third = repo.sentencesByPoint.get(point.id)[2]
    const used = new Set()
    for (;;) {
      const exercise = generate('skeleton_evidence', point.id, { used })
      if (!exercise) break
      used.add(`skeleton_evidence:${exercise.sentenceId}`)
      assert.notEqual(exercise.sentenceId, third.id)
    }
    assert.equal(used.size, 2)
    assert.equal(generate('skeleton_evidence', point.id, { sentenceScope: 'holdout' }).sentenceId, third.id)
  }
  const progress = withLevel(['sk_021'], 'next_day', { lastSeenAt: onDay(-7), nextDueAt: onDay(0) - HOUR })
  progress.lastSessionAt = onDay(-1)
  const [review] = plan({ mode: 'skeleton_group', groupNo: 1 }, progress).exercises
  assert.equal(review.phase, 'warmup')
  assert.equal(review.sentenceId, repo.sentencesByPoint.get('sk_021')[2].id)
})

test('骨架对比：公共词干 + 尾巴能还原两种说法', () => {
  for (const point of repo.skeleton.points) {
    const exercise = generate('skeleton_contrast', point.id)
    checkExercise(exercise)
    exercise.forms.forEach((form, index) => assert.equal(exercise.sharedStem + form.tail, point.contrast_pair[index]))
    assert.ok(exercise.forms[0].tail[0] !== exercise.forms[1].tail[0], '公共词干没有取到最长')
  }
})

test('词汇：1418 个词都能用本类题型出题', () => {
  const kindOf = { hiragana_word: 'vocab_hiragana_recall', kana_written_kanji: 'vocab_hiragana_recall', katakana_word: 'vocab_katakana_decode', kanji_false_friend: 'vocab_false_friend_trap' }
  for (const item of repo.vocab.items) {
    for (const generator of registry.byModule('vocab')) if (generator.kind !== kindOf[item.category]) assert.equal(generate(generator.id, item.id), null)
    const exercise = generate(kindOf[item.category], item.id)
    assert.ok(exercise, item.surface)
    checkExercise(exercise)
    assert.equal(exercise.options.length, 4)
    const shown = item.example_ja.slice(exercise.highlight.start, exercise.highlight.end)
    assert.ok(shown && shown[0] === item.surface[0], `${item.surface} 高亮成了 ${shown}`)
    if (item.category === 'kana_written_kanji') assert.equal(exercise.revealKanji, item.clue_zh)
    if (item.category === 'hiragana_word') assert.equal(exercise.revealKanji, '')
    if (item.category === 'katakana_word') {
      assert.equal(exercise.soundHint.map((part) => part.unit).join(''), item.surface)
      assert.ok(exercise.soundHint.every((part) => part.romajiLabel) && exercise.revealOrigin)
    }
    if (item.category === 'kanji_false_friend') {
      const trap = exercise.options.find((option) => option.id === exercise.trapId)
      assert.equal(`中文直觉误解：${trap.text}`, item.clue_zh)
      assert.notEqual(exercise.trapId, exercise.answerId)
    }
  }
})

test('阅读：72 篇的拆行、折叠区间、求助层级和理解抽查都对得上原文', () => {
  for (const passage of repo.reading.passages) {
    const guided = generate('reading_guided', passage.id)
    checkExercise(guided)
    assert.equal(guided.lines.map((line) => line.ja).join('／'), passage.ja)
    assert.equal(guided.lines.map((line) => line.zh).join('／'), passage.zh)
    if (passage.restored_ja) assert.equal(guided.lines.map((line) => line.restoredJa).join('／'), passage.restored_ja)
    assert.equal(guided.lines.flatMap((line) => line.folds).length, passage.modifier_fold_target.length)
    for (const line of guided.lines) {
      assert.equal(joined(line.segments), line.ja)
      for (const fold of line.folds) {
        assert.equal(line.ja.slice(fold.start, fold.end), fold.phrase)
        assert.equal(line.ja.slice(fold.headStart, fold.end), fold.head)
      }
    }
    assert.deepEqual(guided.hints.map((hint) => hint.level), [1, 2, 3])
    assert.equal(guided.hints[1].available, passage.restored_ja !== '')
    assert.equal(guided.hasRestored, passage.restored_ja.trim() !== '')

    const check = generate('reading_spot_check', passage.id)
    checkExercise(check)
    assert.equal(joined(check.targetSegmentIndexes.map((index) => check.segments[index])), passage.check_evidence_span)
    assert.ok(check.segments.filter((segment) => segment.text.includes('／')).every((segment) => segment.lineBreak && !segment.clickable))
  }
})

const lessonIds = (groupId) => {
  const group = repo.groupById.get(groupId)
  return repo.coreKanaByGroup.get(groupId).map((item) => item.id).filter((id) => group.base_chars.includes(repo.kanaById.get(id).char))
}
/** 按教学顺序，排在某组第一课之前的假名。 */
const taughtBefore = (groupId) => {
  const lessons = curriculumOf().filter((lesson) => lesson.module === 'kana')
  return new Set(lessons.slice(0, lessons.findIndex((lesson) => lesson.groupId === groupId)).flatMap((lesson) => lesson.itemIds.map((id) => repo.kanaById.get(id).char)))
}

/** 一路做下来，每一题露出的假名都必须已经见过。seen 会随讲解卡增加。 */
function checkNoPeeking(session, seen) {
  for (const exercise of session.exercises) {
    const where = `${session.titleZh} ${exercise.id}`
    if (exercise.kind === 'kana_intro') {
      seen.add(exercise.char)
      for (const word of exercise.sampleWords) assert.ok(unitsOf(word.surface).every((unit) => seen.has(unit)), `${where} 例词 ${word.surface} 偷跑`)
      if (exercise.script === 'hiragana') assert.equal(exercise.showPairChar, false)
    }
    const shown =
      exercise.kind === 'kana_word_fill' ? [...unitsOf(exercise.surface), ...exercise.options.map((option) => option.text)]
      : exercise.kind === 'kana_font_hunt' ? exercise.cells.map((cell) => cell.char)
      : exercise.kind === 'kana_confusable_duel' ? exercise.options.flatMap((option) => unitsOf(option.text))
      : exercise.kind === 'kana_word_sprint' ? exercise.words.flatMap((word) => unitsOf(word.surface))
      : exercise.kind === 'kana_word_read' ? unitsOf(exercise.surface)
      : exercise.kind === 'kana_mini_read' ? exercise.lines.flatMap((line) => unitsOf(line.ja))
      : exercise.kind === 'kana_choice' ? [exercise.char]
      : []
    for (const char of shown) assert.ok(seen.has(char), `${where}: ${char} 还没学过`)
    if (exercise.kind === 'kana_choice') {
      const known = new Set([...seen].map((char) => engine.romajiLabel(repo.kanaByChar.get(char))))
      assert.ok(exercise.options.every((option) => known.has(option.text)), `${where} 读音选项偷跑`)
    }
  }
}

test('22 组假名：每个新字见 6～8 次（8 个字以上的拗音课至少 5 次）、隔题复现、多在词里认；不漏字、零偷跑、全员出关、当天用上', () => {
  const words = []
  for (const group of repo.kana.groups) {
    const session = plan({ mode: 'kana_group', groupId: group.id })
    session.exercises.forEach(checkExercise)
    checkNoPeeking(session, taughtBefore(group.id))
    assert.ok(session.exercises.length >= 20 && session.exercises.length <= (group.base_chars.length > 0 ? 40 : 53), `${group.id}: ${session.exercises.length} 步`)
    const intros = session.exercises.filter((exercise) => exercise.kind === 'kana_intro').map((exercise) => exercise.char)
    if (group.base_chars.length > 0) assert.deepEqual(intros, group.base_chars, `${group.id} 漏字`)
    const order = phases(session).map((phase) => ['learn', 'drill', 'checkout', 'read'].indexOf(phase))
    assert.deepEqual(order, [...order].sort(), `${group.id} 步骤乱了`)

    const drill = inPhase(session, 'drill')
    assert.equal(drill[0].kind, 'kana_font_hunt')
    session.exercises.forEach((exercise, i) => i && exercise.phase !== 'read' && assert.notEqual(exercise.itemIds[0], session.exercises[i - 1].itemIds[0], `${group.id} 第 ${i + 1} 题连着考同一个字`))
    assert.deepEqual(inPhase(session, 'read').map((exercise) => exercise.kind), ['kana_mini_read'], `${group.id} 课末没有小读`)
    const checkout = inPhase(session, 'checkout')
    assert.deepEqual(checkout.map((exercise) => exercise.char).sort(), [...intros].sort(), `${group.id} 出关没考全`)
    for (const exercise of checkout) assert.equal(exercise.kind, ['ー', 'っ', 'ッ'].includes(exercise.char) ? 'kana_choice' : 'kana_romaji_input')
    for (const char of intros) {
      const times = session.exercises.filter((exercise) => exercise.itemIds.includes(kanaId(char))).length
      assert.ok(times >= (intros.length < 8 ? 6 : 5) && times <= 8, `${group.id} ${char} 出现 ${times} 次`)
    }
    words.push(drill.filter((exercise) => exercise.wordId).length / drill.length)
  }
  // 拗音课可用的词少，看整体。
  assert.ok(words.reduce((sum, share) => sum + share, 0) / words.length >= 0.5, '混练里放在词里认的不到一半')
})

test('h01 逐步核对：2 张卡 → 2 题 → 3 张卡 → 3 题，第一张例词只有 いい', () => {
  const session = plan({ mode: 'kana_group', groupId: 'h01' })
  assert.deepEqual(kinds(session).slice(0, 10), [...Array(2).fill('kana_intro'), ...Array(2).fill('kana_choice'), ...Array(3).fill('kana_intro'), ...Array(3).fill('kana_choice')])
  assert.deepEqual(session.exercises[0].sampleWords.map((word) => word.surface), ['いい'])
  assert.ok(session.exercises.slice(2, 4).every((exercise) => exercise.options.length === 2), '只学了两个字，就只有两个选项')
  assert.ok(!kinds(session).includes('kana_confusable_duel'), '还没有易混对')
  const [read] = inPhase(session, 'read')
  assert.deepEqual(read.lines.slice(0, 2).map((line) => line.ja), ['ない', 'する'], '开头答应过今天能读懂这两个')
})

test('按路线连着学完全部假名课：每个 core 假名都讲到，全程零偷跑，平1平2 不出现没教的浊音', () => {
  let progress = fresh()
  let now = NOW
  const seen = new Set()
  const lessons = curriculumOf().filter((lesson) => lesson.module === 'kana')
  assert.deepEqual(lessons.flatMap((lesson) => lesson.itemIds).sort(), [...repo.moduleIds.kana].sort())
  for (const groupId of ['h01', 'h02']) {
    const session = plan({ mode: 'recommended', now }, progress)
    assert.ok(session.exercises.flatMap((exercise) => exercise.cells?.map((cell) => cell.char) ?? []).every((char) => !['じ', 'ず'].includes(char)))
    checkNoPeeking(session, seen)
    assert.equal(nextLesson(progress, balanced).groupId, groupId)
    ;({ progress, now } = study(progress, session, now))
  }
  for (const group of repo.kana.groups) {
    for (let guard = 0; guard < 8 && !repo.coreKanaByGroup.get(group.id).every((item) => hasMet(progress, item.id)); guard += 1) {
      const session = plan({ mode: 'kana_group', groupId: group.id, now }, progress)
      checkNoPeeking(session, seen)
      ;({ progress, now } = study(progress, session, now))
    }
  }
  assert.deepEqual([...seen].sort(), repo.moduleIds.kana.map((id) => repo.kanaById.get(id).char).sort())
})

test('速刷方案没有讲解卡，学过的组直接混练', () => {
  for (const group of repo.kana.groups) {
    const session = plan({ mode: 'kana_group', groupId: group.id }, fresh(), sprint)
    assert.ok(session.exercises.length >= 14 && !kinds(session).includes('kana_intro'), group.id)
    const ids = repo.coreKanaByGroup.get(group.id).map((item) => item.id)
    const later = plan({ mode: 'kana_group', groupId: group.id }, withLevel(ids, 'next_day'))
    assert.ok(later.exercises.length >= 10 && !kinds(later).includes('kana_intro') && later.exercises.some((exercise) => exercise.isHardEvidence), group.id)
  }
})

test('出关检验：答错插回队尾，最多重考 2 次，仍不稳就放行并排进下次热身', () => {
  const session = plan({ mode: 'kana_group', groupId: 'h01' })
  const [target] = inPhase(session, 'checkout')
  assert.equal(applyAnswer(session, target.id, true).plan, session)

  const once = applyAnswer(session, target.id, false)
  assert.equal(once.plan.exercises.length, session.exercises.length + 1)
  const retry = once.plan.exercises.at(-2)
  assert.equal(once.plan.exercises.at(-1).phase, 'read', '课末小读始终在最后')
  assert.deepEqual([retry.char, retry.attempt, retry.phase], [target.char, 1, 'checkout'])
  assert.deepEqual([...retry.tiles].sort(), [...target.tiles].sort())
  assert.equal(applyAnswer(once.plan, target.id, false).plan.exercises.length, once.plan.exercises.length, '重复提交不重复排')

  const always = (exercise) => !(exercise.phase === 'checkout' && exercise.itemIds[0] === target.itemIds[0])
  const done = study(fresh(), session, NOW, always)
  assert.equal(done.plan.exercises.length, session.exercises.length + 2)
  assert.deepEqual(done.progress.priorityWarmupIds, target.itemIds)
  assert.equal(done.progress.completedSessions, 1, '没过也能结束这一课')
  assert.notEqual(nextLesson(done.progress, balanced).groupId, 'h01', '不挡下一课')

  const tomorrow = plan({ mode: 'recommended', now: onDay(1) }, done.progress)
  assert.equal(tomorrow.exercises[0].phase, 'warmup')
  assert.deepEqual(tomorrow.exercises[0].itemIds.slice(0, 1), target.itemIds)
  const cleared = applyExerciseResult(done.progress, toExerciseResult(tomorrow.exercises[0], { correct: true, answeredAt: onDay(1) }))
  assert.deepEqual(cleared.priorityWarmupIds, [])
})

test('平时答错：隔 3 题原题再考一次，只加一次；界面只在真会重考时才说', () => {
  const session = plan({ mode: 'recommended' })
  const at = session.exercises.findIndex((exercise) => exercise.kind === 'kana_choice')
  const wrong = session.exercises[at]
  assert.equal(applyAnswer(session, wrong.id, true).plan, session)
  assert.equal(retryDistance(session, wrong), null)
  const once = applyAnswer(session, wrong.id, false).plan
  assert.equal(once.exercises.length, session.exercises.length + 1)
  const retry = once.exercises[at + 4]
  assert.deepEqual([retry.char, retry.attempt, retry.answerId], [wrong.char, 1, wrong.answerId])
  assert.equal(retryDistance(once, wrong), 4)
  assert.equal(applyAnswer(once, wrong.id, false).plan, once, '重复提交不重复排')
  assert.equal(applyAnswer(once, retry.id, false).plan, once, '再错就不再加，留给出关检验')
  assert.equal(retryDistance(once, retry), null)

  // 每一题都答错：步骤顺序不乱，小读仍在最后，总长有上限。
  const { plan: all } = study(fresh(), session, NOW, () => false)
  const order = phases(all).map((phase) => ['learn', 'drill', 'checkout', 'read'].indexOf(phase))
  assert.deepEqual(order, [...order].sort())
  assert.equal(all.exercises.at(-1).phase, 'read')
  assert.ok(all.exercises.filter((exercise) => exercise.phase !== 'checkout').length <= 60)

  // 只答一次的场合、读过答案的短文，都不重考。
  for (const options of [{ mode: 'mixed_showcase' }, { mode: 'baseline' }, { mode: 'exam', examId: 'exam_hiragana' }, { mode: 'reading_level', level: 1 }]) {
    const other = plan(options)
    for (const exercise of other.exercises) assert.equal(applyAnswer(other, exercise.id, false).plan, other, options.mode)
  }
  // 最后一题答错也排得进去。
  const drill = plan({ mode: 'kana_group', groupId: 'h03', exerciseKind: 'kana_choice' })
  assert.equal(retryDistance(applyAnswer(drill, drill.exercises.at(-1).id, false).plan, drill.exercises.at(-1)), 1)
})

test('压缩后的路线：平假名 17 课、片假名 15 课，少见外来音插进句子站；一个字都不少', () => {
  const lessons = curriculumOf()
  const count = (track) => lessons.filter((lesson) => lesson.track === track).length
  assert.deepEqual(['hiragana', 'katakana', 'skeleton', 'vocab', 'reading'].map(count), [17, 15, 32, 47, 23])
  assert.equal(new Set(lessons.map((lesson) => lesson.id)).size, lessons.length)
  const kana = lessons.filter((lesson) => lesson.module === 'kana')
  assert.deepEqual(kana.flatMap((lesson) => lesson.itemIds).sort(), [...repo.moduleIds.kana].sort())
  assert.ok(kana.every((lesson) => lesson.itemIds.length >= 4 && lesson.itemIds.length <= 10))
  const rare = kana.filter((lesson) => lesson.track === 'skeleton')
  assert.equal(rare.length, 2)
  const skeleton = lessons.filter((lesson) => lesson.track === 'skeleton')
  assert.deepEqual(rare.map((lesson) => skeleton.indexOf(lesson)), [4, 9])
  // 推迟得起：句子和短文里一个都用不到。
  const texts = [...repo.skeleton.sentences.map((sentence) => sentence.ja), ...repo.reading.passages.map((passage) => JSON.stringify(passage)), ...repo.vocabByTier.get('core').map((item) => item.surface + item.example_ja)]
  for (const char of rare.flatMap((lesson) => lesson.itemIds).map(charOf)) assert.ok(texts.every((text) => !text.includes(char)), `${char} 在句子里要用`)
})

/** 句子、词、短文各挑着学几项，都已到期。 */
const pickedAhead = () => withLevel([...repo.moduleIds.skeleton.slice(0, 12), ...repo.moduleIds.vocab.slice(0, 20), ...repo.moduleIds.reading.slice(0, 3)], 'seen_today', { nextDueAt: NOW - DAY })

test('假名没学完：推荐课只有假名、只考教过的；先平假名再片假名；挑着学的句子和词留着，学完再分批复习', () => {
  const picked = pickedAhead()
  picked.priorityWarmupIds = [repo.moduleIds.skeleton[0]]
  const kept = Object.keys(picked.items)
  let progress = picked
  const tracks = []
  const seen = new Set()
  let day = 0
  // 隔几天断学一次，把「久别回归」也走到。
  for (; day < 120; day += tracks.length % 9 === 8 ? 9 : 1) {
    const lesson = nextLesson(progress, balanced)
    if (!['hiragana', 'katakana'].includes(lesson.track)) break
    const session = plan({ mode: 'recommended', now: onDay(day) }, progress)
    tracks.push(session.isComeback ? 'comeback' : session.step === 'consolidation' ? 'consolidation' : lesson.track)
    assert.ok(session.exercises.length > 0 && session.exercises.every((exercise) => exercise.module === 'kana'), `第 ${day} 天混进了句子或词`)
    checkNoPeeking(session, seen)
    ;({ progress } = study(progress, session, onDay(day)))
  }
  assert.ok(['comeback', 'consolidation', 'hiragana', 'katakana'].every((kind) => tracks.includes(kind)), String(new Set(tracks)))
  assert.ok(tracks.lastIndexOf('hiragana') < tracks.indexOf('katakana'), '平假名学完才开始片假名')
  for (const id of kept) assert.deepEqual(progress.items[id], picked.items[id], '挑着学的记录原样保留')

  // 假名学完：欠着的一批一批还，每节都有上限，几节之内还清。
  const owed = () => kept.filter((id) => progress.items[id].nextDueAt === picked.items[id].nextDueAt && progress.items[id].seenCount === picked.items[id].seenCount).length
  assert.equal(owed(), kept.length)
  for (let i = 0; i < 6 && owed() > 0; i += 1, day += 1) {
    const session = plan({ mode: 'recommended', now: onDay(day) }, progress)
    assert.ok(inPhase(session, 'warmup').length <= balanced.review.consolidation)
    ;({ progress } = study(progress, session, onDay(day)))
  }
  assert.equal(owed(), 0)
})

test('自己点进去练句子和词：假名没学完也照常带复习', () => {
  const session = plan({ mode: 'skeleton_group', groupNo: 5 }, pickedAhead())
  assert.ok(inPhase(session, 'warmup').length > 0 && session.exercises.every((exercise) => exercise.module === 'skeleton'))
})

test('旧存档：体验里混进来的零星假名不拿来考，轮到它那一课照样先讲', () => {
  const session = plan({ mode: 'mixed_showcase' })
  let { progress } = study(fresh(), plan({ mode: 'recommended' }), NOW)
  // 旧版会把体验也记进进度。
  progress = study(progress, session, NOW + HOUR).progress
  assert.ok(progress.items[kanaId('た')] && progress.items[kanaId('シ')])
  const second = plan({ mode: 'recommended', now: onDay(1) }, progress)
  assert.ok(second.exercises.every((exercise) => exercise.module === 'kana'))
  checkNoPeeking(second, new Set(repo.groupById.get('h01').base_chars))
  let day = 1
  const intros = []
  for (; day < 8; day += 1) {
    const next = plan({ mode: 'recommended', now: onDay(day) }, progress)
    intros.push(...next.exercises.filter((exercise) => exercise.kind === 'kana_intro').map((exercise) => exercise.char))
    ;({ progress } = study(progress, next, onDay(day)))
  }
  assert.equal(intros.filter((char) => char === 'た').length, 1)
})

test('旧存档：按老课表学到任何一处都能接着学，学过的不清零、不重讲', () => {
  // 老课表：片假名浊音 4～6 个一课，拗音 5～6 个一课，全部排完才算学完片假名。
  const order = repo.kana.groups.flatMap((group) => repo.coreKanaByGroup.get(group.id).map((item) => item.id))
  for (let known = 5; known <= order.length; known += 9) {
    const ids = order.slice(0, known)
    const progress = withLevel(ids, 'next_day')
    progress.lastSessionAt = onDay(-1)
    const lesson = nextLesson(progress, balanced)
    const session = plan({ mode: 'recommended' }, progress)
    assert.ok(session.exercises.length > 0)
    const intros = session.exercises.filter((exercise) => exercise.kind === 'kana_intro').map((exercise) => kanaId(exercise.char))
    assert.ok(intros.every((id) => !ids.includes(id)), `学过 ${known} 个：又讲了一遍`)
    if (lesson.module === 'kana') assert.deepEqual(intros, lesson.itemIds.filter((id) => !ids.includes(id)))
    checkNoPeeking(session, new Set(ids.map(charOf)))
  }
  // 当时已经开始学句子、片假名还没学完的人：先补完片假名，句子记录不动。
  const midway = { ...pickedAhead() }
  midway.items = { ...midway.items, ...withLevel(order.filter((id) => repo.kanaById.get(id).script === 'hiragana'), 'next_day').items }
  assert.equal(nextLesson(midway, balanced).id, 'k01_base')
  // 外来音全学过的，句子站里那两课直接算学完。
  const all = withLevel(order, 'next_day')
  assert.equal(nextLesson(all, balanced).module, 'vocab')
  assert.equal(computeDashboardStats(all).stations[2].lessonsDone, 2)
})

test('少见外来音：片假名站不等它，考试不考它，学到之前不出现，句子站里正常教', () => {
  const rare = curriculumOf().filter((lesson) => lesson.track === 'skeleton' && lesson.module === 'kana')
  const rareChars = rare.flatMap((lesson) => lesson.itemIds).map(charOf)
  const done = kanaDone(fresh())
  assert.equal(suggestedExam({ ...done, exams: { exam_hiragana: { passed: true } } }, balanced), 'exam_kana_all')
  for (let i = 0; i < 20; i += 1)
    for (const exercise of plan({ mode: 'exam', examId: 'exam_kana_all', seed: `rare${i}` }).exercises) {
      const shown = [exercise.char, exercise.surface, ...(exercise.words ?? []).map((word) => word.surface)].filter(Boolean).join()
      assert.ok(rareChars.every((char) => !shown.includes(char)), shown)
    }
  // 考过假名总考也不当作会了；考过句子站才算。
  const pass = (examId) => ({ ...fresh(), exams: { [examId]: { passed: true } } })
  const id = rare[0].itemIds[0]
  assert.deepEqual([isKanaLit(pass('exam_kana_all'), kanaId('ファ')), isKanaLit(pass('exam_kana_all'), id), isKanaLit(pass('exam_skeleton'), id)], [true, false, true])
  const ready = { ...done, items: { ...done.items, ...withLevel(curriculumOf().filter((lesson) => lesson.track === 'skeleton').slice(0, 4).flatMap((lesson) => lesson.itemIds), 'solid').items, ...withLevel(repo.vocabByTier.get('core').slice(0, 120).map((item) => item.id), 'solid').items } }
  ready.lastSessionAt = onDay(-1)
  assert.equal(nextLesson(ready, balanced).id, rare[0].id)
  const session = plan({ mode: 'recommended' }, ready)
  assert.deepEqual(session.exercises.filter((exercise) => exercise.kind === 'kana_intro').map((exercise) => exercise.char), rare[0].itemIds.map(charOf))
  checkNoPeeking(session, new Set(mainKanaIds().map(charOf)))
})

test('任意一组假名都能单独练任意题型', () => {
  for (const group of repo.kana.groups)
    for (const generator of registry.byModule('kana')) {
      const session = plan({ mode: 'kana_group', groupId: group.id, exerciseKind: generator.kind })
      if (generator.kind === 'kana_mini_read') { assert.ok(session.exercises.length >= 1); continue }
      const expected = generator.kind === 'kana_intro' ? Math.min(10, repo.coreKanaByGroup.get(group.id).length) : 10
      assert.equal(session.exercises.length, expected, `${group.id}/${generator.kind}`)
      assert.ok(session.exercises.every((exercise) => exercise.kind === generator.kind))
      session.exercises.forEach(checkExercise)
    }
  assert.throws(() => plan({ mode: 'kana_group', groupId: 'h01', exerciseKind: 'reading_guided' }), /没有题型/)
})

test('10 组骨架、10 批词表、4 级阅读都能开课', () => {
  for (const preset of PRESETS) {
    for (let groupNo = 1; groupNo <= 10; groupNo += 1) {
      const session = plan({ mode: 'skeleton_group', groupNo }, fresh(), preset)
      session.exercises.forEach(checkExercise)
      assert.ok(session.exercises.length >= 14 && session.exercises.length <= 18, `第 ${groupNo} 组 ${session.exercises.length} 步`)
      const order = phases(session).map((phase) => ['warmup', 'learn', 'drill', 'checkout'].indexOf(phase))
      assert.deepEqual(order, [...order].sort())
      assert.ok([3, 4].includes(inPhase(session, 'checkout').length))
      assert.ok(session.exercises.every((exercise) => !exercise.sentenceId?.endsWith('_3')), '第 3 句提前露面')
      if (preset === balanced) {
        assert.equal(session.exercises[0].kind, 'skeleton_contrast')
        assert.ok(kinds(session).includes('skeleton_evidence') && kinds(session).includes('skeleton_trap_judge'))
      }
    }
    for (let batchNo = 1; batchNo <= 10; batchNo += 1) {
      const session = plan({ mode: 'vocab_batch', batchNo }, fresh(), preset)
      assert.equal(session.exercises.length, preset.sessionSize)
      assert.ok(session.exercises.every((exercise) => repo.vocabById.get(exercise.vocabId).batch_no === batchNo))
    }
    for (let level = 1; level <= 4; level += 1) {
      const session = plan({ mode: 'reading_level', level }, fresh(), preset)
      assert.ok(session.exercises.length >= 6)
      assert.ok(session.exercises.every((exercise) => repo.passageById.get(exercise.passageId).level === level))
    }
  }
  const katakana = plan({ mode: 'vocab_batch', batchNo: 3, category: 'katakana_word' })
  assert.ok(katakana.exercises.every((exercise) => exercise.kind === 'vocab_katakana_decode'))
  const single = plan({ mode: 'reading_level', passageId: 'rd_308' })
  assert.deepEqual(kinds(single), ['reading_guided', 'reading_spot_check'])
  assert.throws(() => plan({ mode: 'kana_group', groupId: 'x99' }))
  assert.throws(() => plan({ mode: 'skeleton_group', groupNo: 11 }))
  assert.throws(() => plan({ mode: 'reading_level', passageId: 'nope' }))
})

test('全景体验：10 题固定路线，先假名后真文', () => {
  const session = plan({ mode: 'mixed_showcase' })
  assert.deepEqual(kinds(session), [
    'kana_font_hunt', 'kana_confusable_duel', 'kana_confusable_duel', 'kana_word_fill', 'skeleton_contrast',
    'skeleton_evidence', 'skeleton_trap_judge', 'vocab_false_friend_trap', 'reading_guided', 'reading_spot_check',
  ])
  session.exercises.forEach(checkExercise)
  assert.equal(session.exercises[0].targetChar, 'た')
  assert.equal(session.exercises[6].ja, '兄が弟に殴られた。')
  const friends = new Set(Array.from({ length: 40 }, (_, i) => plan({ mode: 'mixed_showcase', seed: `s${i}` }).exercises[7].surface))
  assert.deepEqual([...friends].sort(), [...SHOWCASE_FALSE_FRIENDS].sort())
  assert.ok(!friends.has('私'))
  const passage = repo.passageById.get(session.exercises[8].passageId)
  assert.deepEqual([passage.title_zh, passage.level, passage.genre], ['加班', 3, 'tweet'])
  assert.ok(session.exercises[8].hasRestored)
  assert.equal(session.exercises[3].promptZh, '寿司 = す□')
  assert.ok(session.exercises[8].lines.some((line) => line.folds.length > 0) && session.exercises[8].hints[1].available)
})

test('彩蛋：h03 起才有，且只用已解锁的假名', () => {
  assert.equal(plan({ mode: 'kana_group', groupId: 'h02' }).easterEgg, null)
  for (let order = 3; order <= 22; order += 1) {
    const egg = buildRealJapaneseEgg(repo, order, createRng(String(order)))
    assert.ok(egg && repo.groupOrder(repo.wordById.get(egg.wordId).group_id) <= order)
  }
  assert.equal(plan({ mode: 'kana_group', groupId: 'h03' }).easterEgg, null, '课末已经读过真句子，不再另送')
  assert.ok(plan({ mode: 'kana_group', groupId: 'h03', exerciseKind: 'kana_choice' }).easterEgg)
})

test('复习：每天开课先清到期的，一个词顺带考几个字；同一天接着学不重复复习', () => {
  const first = study(fresh(), plan({ mode: 'recommended' }), NOW)
  assert.equal(inPhase(plan({ mode: 'recommended' }), 'warmup').length, 0, '第一课没有旧内容')
  assert.equal(inPhase(plan({ mode: 'recommended', now: first.now + 60_000 }, first.progress), 'warmup').length, 0, '全对就不用带')

  // 昨天连学 4 课、20 来个字：今天全部复习到，题数明显少于字数。
  let { progress, now } = first
  for (let i = 0; i < 3; i += 1) ({ progress, now } = study(progress, plan({ mode: 'recommended', now }, progress), now))
  const due = Object.values(progress.items).filter((item) => item.nextDueAt <= onDay(1)).map((item) => item.id)
  const tomorrow = plan({ mode: 'recommended', now: onDay(1) }, progress)
  const review = inPhase(tomorrow, 'warmup')
  const covered = new Set(review.flatMap((exercise) => exercise.itemIds))
  assert.ok(due.length >= 18 && due.every((id) => covered.has(id)), '到期的要全部考到')
  assert.ok(review.length <= due.length * 0.7, `${due.length} 个字用了 ${review.length} 题`)
  assert.ok(review.filter((exercise) => exercise.kind === 'kana_word_read').length >= review.length * 0.6, '主要用词来考')
  assert.equal(tomorrow.step, 'lesson')
  assert.equal(tomorrow.exercises.findIndex((exercise) => exercise.phase !== 'warmup'), review.length, '复习全部排在新课前面')
  assert.ok(inPhase(plan({ mode: 'kana_group', groupId: 'h04', now: onDay(1) }, progress), 'warmup').length <= balanced.review.picked, '自己挑的课只带几题')

  // 三个字始终没过：下一课最先练它们。
  const failing = new Set(lessonIds('h01').slice(0, 3))
  const shaky = study(fresh(), plan({ mode: 'recommended' }), NOW, (exercise) => !(exercise.phase === 'checkout' && failing.has(exercise.itemIds[0])))
  const same = inPhase(plan({ mode: 'recommended', now: shaky.now + 60_000 }, shaky.progress), 'warmup')
  assert.ok([...failing].every((id) => same.some((exercise) => exercise.itemIds.includes(id))))
})

test('巩固课：积压太多就先停新课；每 5 节新课插一节；只复习和读，做完接着上新课', () => {
  // 骨架一题只考一个点，30 个到期一节课清不完。
  const heavy = kanaDone(withLevel(repo.moduleIds.skeleton.slice(0, 30), 'next_day', { nextDueAt: NOW - DAY }))
  heavy.lastSessionAt = onDay(-1)
  const relief = plan({ mode: 'recommended' }, heavy)
  assert.equal(relief.step, 'consolidation')
  assert.equal(inPhase(relief, 'warmup').length, balanced.review.consolidation)

  let progress = fresh()
  let now = NOW
  const steps = []
  for (let i = 0; i < 13; i += 1) {
    const session = plan({ mode: 'recommended', now }, progress)
    steps.push(session.step)
    if (session.step === 'consolidation') {
      session.exercises.forEach(checkExercise)
      assert.ok(session.exercises.every((exercise) => ['warmup', 'read'].includes(exercise.phase) && exercise.itemIds.every((id) => hasMet(progress, id))), '巩固课混进了新内容')
      assert.ok(inPhase(session, 'warmup').length >= 10)
      assert.equal(inPhase(session, 'read').length, 2)
      assert.ok(session.exercises.filter((exercise) => exercise.kind === 'kana_mini_read').every((exercise) => exercise.newChars.length === 0))
    }
    ;({ progress, now } = study(progress, session, now))
  }
  assert.deepEqual(steps.map((step) => step === 'consolidation'), [false, false, false, false, false, true, false, false, false, false, false, true, false])
})

test('整词认读：错误选项只读错一个字，只降那个字的级', () => {
  let checked = 0
  for (const id of repo.moduleIds.kana) {
    const exercise = generate('kana_word_read', id, { stage: 3 })
    if (!exercise) continue
    checkExercise(exercise)
    checked += 1
    assert.ok(exercise.itemIds.includes(id) && exercise.options.length >= 3)
    assert.ok(isWordRomajiAccepted(exercise.romaji, repo.wordById.get(exercise.wordId).romaji), exercise.surface)
    assert.equal(exercise.options.filter((option) => isWordRomajiAccepted(option.text, exercise.romaji)).length, 1, `${exercise.surface} 不止一个对的`)
    assert.deepEqual(Object.keys(exercise.wrongItemIds).sort(), exercise.options.map((option) => option.id).filter((option) => option !== exercise.answerId).sort())
    assert.ok(Object.values(exercise.wrongItemIds).every((ids) => ids.length === 1 && exercise.itemIds.includes(ids[0])))
    assert.ok(Object.values(exercise.wrongItemIds).some((ids) => ids[0] === id), `${exercise.surface} 没有针对 ${repo.kanaById.get(id).char} 的陷阱`)
  }
  assert.ok(checked > 160, `只有 ${checked} 个字能放进词里考`)

  const exercise = generate('kana_word_read', kanaId('こ'), { stage: 3 })
  const [optionId, [missed]] = Object.entries(exercise.wrongItemIds)[0]
  assert.ok(optionId)
  const after = applyExerciseResult(withLevel(exercise.itemIds, 'solid'), toExerciseResult(exercise, { correct: false, answeredAt: NOW, wrongItemIds: [missed] }))
  for (const itemId of exercise.itemIds) assert.equal(levelOf(after, itemId), itemId === missed ? 'next_day' : 'solid')
})

test('同日连学不设上限：8 课都能开，第 2 课起只给一句提醒', () => {
  let progress = fresh()
  let now = NOW
  assert.equal(gentleRestTip(progress, now), null)
  for (let count = 1; count <= 8; count += 1) {
    const session = plan({ mode: 'recommended', now }, progress)
    assert.ok(session.exercises.length >= 12, `第 ${count} 课`)
    assert.equal(session.gentleRestTipZh === null, count <= 2)
    const before = nextLesson(progress, balanced).id
    ;({ progress, now } = study(progress, session, now))
    assert.equal(nextLesson(progress, balanced).id === before, session.step === 'consolidation', '新课答对就开放下一课')
    assert.equal(progress.todaySessionsCount, count)
  }
  assert.ok(gentleRestTip(progress, now).includes('8 课'))
  assert.equal(gentleRestTip(progress, onDay(1)), null)
})

test('断学超过 7 天：先来 10 题回归热身，只含学过的；做完恢复正常', () => {
  let { progress } = study(fresh(), plan({ mode: 'recommended' }), NOW)
  assert.equal(plan({ mode: 'recommended', now: onDay(7) }, progress).isComeback, false)
  const back = plan({ mode: 'recommended', now: onDay(8) }, progress)
  assert.ok(back.isComeback && back.exercises.length === 10)
  assert.ok(back.exercises.every((exercise) => exercise.phase === 'warmup' && !exercise.isExposure && exercise.itemIds.every((id) => hasMet(progress, id))))
  assert.doesNotMatch(back.titleZh, /欠|待复习|\d{2,}/)
  ;({ progress } = study(progress, back, onDay(8)))
  assert.equal(plan({ mode: 'recommended', now: onDay(8) + HOUR }, progress).isComeback, false)
  assert.equal(plan({ mode: 'kana_group', groupId: 'h02', now: onDay(30) }, progress).isComeback, false, '自己点的课不打断')
})

test('推荐路线：两套方案 × 全对/七成五，学完全程；平假名先过关，按需词和毕业卷从不出现', () => {
  for (const preset of PRESETS)
    for (const accuracy of [1, 0.75]) {
      const rng = createRng(`${preset.id}${accuracy}`)
      let progress = createInitialProgress(NOW, preset.id)
      const modules = new Set()
      // 每天两节，中间夹着巩固课。
      const days = accuracy === 1 ? 170 : 60
      for (let day = 0; day < days; day += 0.5) {
        const lesson = nextLesson(progress, preset)
        if (lesson && lesson.track !== 'hiragana') assert.ok(progress.unlockedKanaGroupOrder >= 12, '平假名没过关就进了下一站')
        if (!lesson && accuracy === 1) break
        const now = onDay(Math.floor(day)) + (day % 1) * 8 * HOUR
        const session = buildSessionPlan({ mode: 'recommended', now }, progress, preset)
        const where = `${preset.id} 第 ${day} 天 ${lesson?.id}`
        assert.ok(inPhase(session, 'warmup').length <= (session.step === 'lesson' ? preset.review.lesson : preset.review.consolidation), where)
        assert.ok(session.exercises.length >= (session.step === 'lesson' && lesson.module === 'reading' ? lesson.itemIds.length : 6) && session.exercises.length <= 60, `${where} ${session.exercises.length} 题`)
        for (const exercise of session.exercises) {
          checkExercise(exercise)
          modules.add(exercise.module)
          if (exercise.vocabId) assert.notEqual(vocabTierOf(repo.vocabById.get(exercise.vocabId)), 'on_demand', where)
          if (exercise.passageId) assert.ok(!EXAM_RESERVED_PASSAGE_IDS.includes(exercise.passageId), where)
        }
        ;({ progress } = study(progress, session, now, () => rng.next() < accuracy))
      }
      assert.ok(progress.unlockedKanaGroupOrder >= 12, `${preset.id} ${accuracy}`)
      if (accuracy < 1) continue
      assert.deepEqual([...modules].sort(), ['kana', 'reading', 'skeleton', 'vocab'])
      const left = curriculumOf().filter((lesson) => !isLessonDone(progress, lesson, 0.8))
      assert.equal(left.length, 0, `${preset.id} 还剩 ${left.length} 课：${left.slice(0, 5).map((lesson) => lesson.id)}`)
      assert.ok(plan({ mode: 'recommended', now: onDay(days) }, progress, preset).exercises.length > 0, '全部学完后还能保持手感')
    }
})

test('复习时，刚答错的易混字单独考，不混在词里', () => {
  const ids = ['h01', 'h02', 'h03', 'h04', 'h05', 'h06'].flatMap((group) => repo.coreKanaByGroup.get(group).map((item) => item.id))
  const progress = withLevel(ids, 'next_day', { nextDueAt: NOW - DAY, streak: 0, wrongCount: 1, hardEvidencePassed: true })
  progress.unlockedKanaGroupOrder = 7
  progress.lastSessionAt = onDay(-1)
  const [first] = plan({ mode: 'recommended' }, progress).exercises
  assert.deepEqual([first.role, first.phase], ['review', 'warmup'])
  const char = repo.kanaById.get(first.itemIds[0]).char
  assert.ok((repo.confusablesByChar.get(char) ?? []).some((entry) => repo.groupOrder(entry.unlock_group_id) <= 6), char)
})

test('词表三层：371 必学 / 517 片假名 / 530 按需；片假名词答错才进复习', () => {
  const sizes = Object.fromEntries([...repo.vocabByTier].map(([tier, items]) => [tier, items.length]))
  assert.deepEqual(sizes, { core: 371, katakana_skill: 517, on_demand: 530 })
  const taught = curriculumOf().filter((lesson) => lesson.track === 'vocab').flatMap((lesson) => lesson.itemIds)
  assert.deepEqual([...taught].sort(), repo.vocabByTier.get('core').map((item) => item.id).sort())

  let progress = applyExerciseResult(fresh(), result('vocab_katakana_decode', 'v_kt_001', NOW))
  assert.equal(progress.items.v_kt_001.nextDueAt, null)
  progress = applyExerciseResult(progress, result('vocab_katakana_decode', 'v_kt_001', NOW + 1, { correct: false }))
  assert.ok(progress.items.v_kt_001.nextDueAt > NOW)
  progress = applyExerciseResult(progress, result('vocab_katakana_decode', 'v_kt_001', NOW + 2))
  assert.equal(progress.items.v_kt_001.nextDueAt, startOfDay(NOW, 1))
  assert.ok(applyExerciseResult(fresh(), result('vocab_hiragana_recall', 'v_hw_001', NOW)).items.v_hw_001.nextDueAt, '必学词答对也要复习')
  assert.ok(plan({ mode: 'vocab_batch', tier: 'on_demand' }).exercises.every((exercise) => vocabTierOf(repo.vocabById.get(exercise.vocabId)) === 'on_demand'))
})

test('同样的输入得到同样的会话，且不修改传入的进度', () => {
  const progress = withLevel(repo.moduleIds.kana.slice(0, 20), 'seen_today')
  const before = structuredClone(progress)
  const session = plan({ mode: 'recommended' }, progress)
  assert.deepEqual(plan({ mode: 'recommended' }, progress), session)
  applyExerciseResult(progress, toExerciseResult(session.exercises[0], { correct: true, answeredAt: NOW }))
  assert.deepEqual(progress, before)
})

test('一键切换方案：同一份内容、同一份进度，题型构成不同', () => {
  const a = kinds(plan({ mode: 'kana_group', groupId: 'h03' }, fresh(), balanced))
  const b = kinds(plan({ mode: 'kana_group', groupId: 'h03' }, fresh(), sprint))
  assert.ok(a.includes('kana_intro') && !b.includes('kana_intro'))
  assert.ok(a.includes('kana_font_hunt') && !b.includes('kana_font_hunt'))
})

test('可插拔：删掉一种题型、换上一种新题型都不用动编排器', () => {
  const without = createRegistry(registry.all.filter((generator) => generator.id !== 'kana_font_hunt'))
  const removed = plan({ mode: 'kana_group', groupId: 'h01' }, fresh(), balanced, { registry: without })
  assert.ok(removed.exercises.length >= 8 && !kinds(removed).includes('kana_font_hunt'))

  const original = registry.get('kana_choice')
  const custom = { ...original, id: 'kana_choice_v2', generate: (ctx) => { const made = original.generate(ctx); return made && { ...made, generatorId: 'kana_choice_v2' } } }
  const preset = { ...balanced, sequences: { ...balanced.sequences, kana: ['kana_intro', 'kana_choice_v2'] } }
  const added = plan({ mode: 'kana_group', groupId: 'h01' }, fresh(), preset, { registry: createRegistry([...registry.all, custom]) })
  assert.ok(added.exercises.some((exercise) => exercise.generatorId === 'kana_choice_v2'))
})

// ---------------------------------------------------------------- 掌握度

const result = (generatorId, itemId, answeredAt, patch = {}) => {
  const { correct = true, hintUsed = false, rtMs = 1000 } = patch
  return { exerciseId: 'x', generatorId, module: registry.get(generatorId).module, hintUsed, answeredAt, items: [{ itemId, correct, rtMs }] }
}

test('跨天晋升：同一天连答 10 次硬证据题也只是「今天认过」', () => {
  const id = kanaId('い')
  let progress = applyExerciseResult(fresh(), result('kana_intro', id, NOW))
  assert.equal(levelOf(progress, id), 'unseen', '只看过讲解不算认得')
  assert.ok(hasMet(progress, id))
  assert.equal(stageOf(progress.items[id]), 1)
  for (let i = 1; i <= 10; i += 1) progress = applyExerciseResult(progress, result('kana_romaji_input', id, NOW + i * 1000))
  assert.equal(levelOf(progress, id), 'seen_today')
  assert.deepEqual(progress.items[id].distinctDays, [dayKey(NOW)])

  const hinted = applyExerciseResult(progress, result('kana_romaji_input', id, onDay(1), { hintUsed: true }))
  assert.equal(levelOf(hinted, id), 'seen_today', '用了提示不算隔天认得')
  assert.equal(hinted.items[id].distinctDays.length, 1)

  progress = applyExerciseResult(progress, result('kana_romaji_input', id, onDay(1)))
  assert.equal(levelOf(progress, id), 'next_day')
  for (let i = 1; i <= 10; i += 1) progress = applyExerciseResult(progress, result('kana_romaji_input', id, onDay(1) + i * 1000))
  assert.equal(levelOf(progress, id), 'next_day')
  for (const day of [4, 11, 13]) progress = applyExerciseResult(progress, result('kana_romaji_input', id, onDay(day)))
  assert.equal(levelOf(progress, id), 'next_day', '天数够了但还没跨满两周')
  progress = applyExerciseResult(progress, result('kana_romaji_input', id, onDay(14)))
  assert.equal(levelOf(progress, id), 'solid')
  assert.deepEqual(progress.items[id].distinctDays, [0, 1, 4, 11, 13, 14].map((n) => dayKey(onDay(n))))
})

test('自然日按当地零点分，不是按 24 小时', () => {
  const id = kanaId('い')
  const night = startOfDay(NOW, 1) - 60_000
  let progress = applyExerciseResult(fresh(), result('kana_choice', id, night))
  progress = applyExerciseResult(progress, result('kana_choice', id, night + 2 * 60_000))
  assert.equal(levelOf(progress, id), 'next_day')
})

test('没有硬证据，隔再多天也到不了 solid', () => {
  const id = kanaId('い')
  let progress = fresh()
  for (let i = 0; i < 20; i += 2) progress = applyExerciseResult(progress, result('kana_choice', id, onDay(i)))
  assert.equal(levelOf(progress, id), 'next_day')
  assert.equal(levelOf(applyExerciseResult(progress, result('kana_romaji_input', id, onDay(20))), id), 'solid')
})

test('四个模块都走得到 solid，且依次经过三档', () => {
  for (const [generatorId, id] of [['kana_romaji_input', kanaId('す')], ['skeleton_evidence', 'sk_001'], ['vocab_false_friend_trap', 'v_ff_001'], ['vocab_hiragana_recall', 'v_hw_001'], ['vocab_katakana_decode', 'v_kt_001'], ['reading_spot_check', 'rd_101']]) {
    let progress = fresh()
    const path = [0, 1, 15].map((n) => levelOf((progress = applyExerciseResult(progress, result(generatorId, id, onDay(n)))), id))
    assert.deepEqual(path, ['seen_today', 'next_day', 'solid'], generatorId)
  }
})

test('降级：答错退一级、清硬证据，10 分钟后就复现；当天补对不能立刻恢复', () => {
  const id = kanaId('す')
  let progress = withLevel([id], 'solid', { hardEvidencePassed: true })
  progress = applyExerciseResult(progress, result('kana_choice', id, NOW, { correct: false }))
  const item = progress.items[id]
  assert.deepEqual([item.level, item.streak, item.hardEvidencePassed, item.wrongCount], ['next_day', 0, false, 1])
  assert.equal(item.nextDueAt, NOW + 10 * 60_000)
  const redo = applyExerciseResult(progress, result('kana_romaji_input', id, NOW + 1))
  assert.equal(levelOf(redo, id), 'next_day', '当天补对不算')
  const tomorrow = applyExerciseResult(redo, result('kana_romaji_input', id, onDay(1)))
  assert.equal(levelOf(tomorrow, id), 'next_day', '第二天补对也不够，要重新跨满两周')
  assert.equal(levelOf(applyExerciseResult(tomorrow, result('kana_romaji_input', id, onDay(13))), id), 'solid')
  progress = applyExerciseResult(progress, result('kana_choice', id, NOW + 1, { correct: false }))
  assert.equal(levelOf(progress, id), 'seen_today')
  progress = applyExerciseResult(progress, result('kana_choice', id, NOW + 2, { correct: false }))
  assert.equal(levelOf(progress, id), 'seen_today', '认过的不会退回没学过')
})

test('间隔：到期答对才依次拉长 1→3→7→15→30→60→120→120；没到期反复刷不加长', () => {
  const id = kanaId('な')
  let progress = fresh()
  let now = NOW
  const gaps = []
  for (let i = 0; i < 8; i += 1) {
    progress = applyExerciseResult(progress, result('kana_choice', id, now))
    gaps.push(Math.round((progress.items[id].nextDueAt - startOfDay(now)) / DAY))
    now = progress.items[id].nextDueAt + 9 * HOUR
  }
  assert.deepEqual(gaps, [1, 3, 7, 15, 30, 60, 120, 120])

  // 短文不用背：读懂后回头看两次，稳了就不再排。
  let read = fresh()
  const days = [0, 7, 37].map((day) => {
    read = applyExerciseResult(read, result('reading_spot_check', 'rd_101', onDay(day)))
    return read.items.rd_101.nextDueAt
  })
  assert.deepEqual(days, [startOfDay(NOW, 7), startOfDay(NOW, 37), null])
  assert.equal(levelOf(read, 'rd_101'), 'solid')

  let crammed = fresh()
  for (let i = 0; i < 8; i += 1) crammed = applyExerciseResult(crammed, result('kana_choice', id, NOW + i * 1000))
  assert.equal(crammed.items[id].nextDueAt, startOfDay(NOW, 1))
})

test('反应时：加权平均；冲刺题按字折算，只降级真正错的假名', () => {
  const id = kanaId('る')
  let progress = applyExerciseResult(fresh(), result('kana_choice', id, NOW, { rtMs: 2000 }))
  assert.equal(progress.items[id].avgRtMs, 2000)
  progress = applyExerciseResult(progress, result('kana_choice', id, NOW, { rtMs: 1000 }))
  assert.equal(progress.items[id].avgRtMs, 1700)

  const exercise = generate('kana_word_sprint', id, { maxKanaOrder: 1 })
  const sprintResult = toExerciseResult(exercise, { correct: false, answeredAt: NOW, rtMs: exercise.charCount * 400, wrongItemIds: [id] })
  assert.ok(sprintResult.items.every((item) => item.rtMs === 400 && item.correct === (item.itemId !== id)))
  const after = applyExerciseResult(withLevel(exercise.itemIds, 'solid'), sprintResult)
  for (const itemId of exercise.itemIds) assert.equal(levelOf(after, itemId), itemId === id ? 'next_day' : 'solid')
})

test('当课答对基础字，立刻开放下一组；浊音不挡路', () => {
  const ids = lessonIds('h01')
  let progress = fresh()
  ids.slice(0, 3).forEach((id, i) => (progress = applyExerciseResult(progress, result('kana_choice', id, NOW + i))))
  assert.equal(progress.unlockedKanaGroupOrder, 1)
  progress = applyExerciseResult(progress, result('kana_choice', ids[3], NOW + 9))
  assert.equal(progress.unlockedKanaGroupOrder, 2)
})

// ---------------------------------------------------------------- 阶段考试

const EXPECTED = { exam_hiragana: 24, exam_kana_all: 28, exam_skeleton: 15, exam_reading: 5 }
/** wrong：各部分错几题。 */
function sit(examId, wrong = {}, rtMs = 900, now = NOW, progress = fresh()) {
  const session = plan({ mode: 'exam', examId, now }, progress)
  const left = { ...wrong }
  const results = session.exercises.map((exercise) => {
    const miss = (left[exercise.examPart] ?? 0) > 0
    if (miss) left[exercise.examPart] -= 1
    // 两步题：意思对、证据错，也算错。
    return toExamResult(exercise, exercise.meaningStep ? { meaningCorrect: true, evidenceCorrect: !miss, rtMs } : { correct: !miss, rtMs })
  })
  return { session, results, evaluation: evaluateExamResult(examId, results, now) }
}

test('四场考试：题量和构成正确，20 个种子都凑得满，全程没有提示', () => {
  assert.deepEqual(EXAM_IDS, Object.keys(EXPECTED))
  for (const examId of EXAM_IDS)
    for (let seed = 0; seed < 20; seed += 1) {
      const { exercises, easterEgg } = plan({ mode: 'exam', examId, seed: `e${seed}` })
      assert.equal(exercises.length, EXPECTED[examId], examId)
      assert.equal(easterEgg, null)
      assert.equal(new Set(exercises.map((exercise) => exercise.id)).size, exercises.length)
      assert.equal(new Set(exercises.map((exercise) => `${exercise.kind}:${exercise.contentKey}`)).size, exercises.length, '同一场不重复出题')
      for (const { part, count } of EXAMS[examId].parts) assert.equal(exercises.filter((exercise) => exercise.examPart === part).length, count, `${examId}/${part}`)
      for (const exercise of exercises) {
        checkExercise(exercise)
        assert.equal(exercise.phase, 'exam')
        assert.ok(!exercise.isExposure && !exercise.readingHint && !exercise.hints)
        if (exercise.soundHint) assert.deepEqual(exercise.soundHint, [])
      }
      if (examId === 'exam_hiragana') {
        assert.ok(exercises.every((exercise) => unitsOf(JSON.stringify(exercise.options ?? '')).every((unit) => /[ぁ-ゖ]/.test(unit))))
        assert.equal(new Set(exercises.filter((exercise) => exercise.font).map((exercise) => exercise.font)).size, 4)
      }
      if (examId === 'exam_kana_all') assert.ok(exercises.some((exercise) => exercise.isKanjiLookalike))
      if (examId === 'exam_skeleton') {
        assert.ok(exercises.every((exercise) => exercise.sentenceId.endsWith('_3') && exercise.meaningStep))
        assert.ok(exercises.filter((exercise) => exercise.examPart === 'two_step').every((exercise) => exercise.kanjiOnlyTrapZh))
        assert.ok(exercises.filter((exercise) => exercise.examPart === 'colloquial').every((exercise) => ['contraction', 'modifier'].includes(repo.pointById.get(exercise.pointId).category)))
      }
      if (examId === 'exam_reading') assert.ok(exercises.every((exercise) => exercise.zh === '' && exercise.meaningStep.options.length === 3))
    }
})

test('毕业盲测 5 篇：5 种体裁、L3/L4，和平时 67 篇完全隔离', () => {
  const reserved = EXAM_RESERVED_PASSAGE_IDS.map((id) => repo.passageById.get(id))
  assert.equal(new Set(reserved.map((passage) => passage.genre)).size, 5)
  assert.ok(reserved.every((passage) => passage.level >= 3))
  assert.deepEqual(plan({ mode: 'exam', examId: 'exam_reading' }).exercises.map((exercise) => exercise.passageId), [...EXAM_RESERVED_PASSAGE_IDS])
  const regular = [repo.moduleIds.reading, repo.regularPassages.map((item) => item.id), [...repo.passagesByLevel.values()].flat().map((item) => item.id), [...repo.passagesByGenre.values()].flat().map((item) => item.id)]
  for (const ids of regular) {
    assert.equal(ids.length, 67)
    assert.ok(ids.every((id) => !EXAM_RESERVED_PASSAGE_IDS.includes(id)))
  }
  assert.ok(curriculumOf().every((lesson) => lesson.itemIds.every((id) => !EXAM_RESERVED_PASSAGE_IDS.includes(id))))
  for (const id of EXAM_RESERVED_PASSAGE_IDS) assert.throws(() => plan({ mode: 'reading_level', passageId: id }))
  // 考过之后也不会被热身或回归热身翻出来。
  const progress = withLevel([...EXAM_RESERVED_PASSAGE_IDS, 'rd_101'], 'seen_today', { nextDueAt: NOW - DAY })
  progress.lastSessionAt = onDay(-20)
  progress.exams = { exam_kana_all: { passed: true } }
  assert.ok(plan({ mode: 'recommended' }, progress).exercises.every((exercise) => exercise.passageId === 'rd_101'))
})

test('评卷：四场的过关线都卡在边界上', () => {
  const passes = (examId, wrong) => sit(examId, wrong).evaluation.passed
  assert.ok(passes('exam_hiragana', { font: 2 }))
  assert.ok(!passes('exam_hiragana', { font: 3 }), '21/24 = 87.5%')
  assert.ok(passes('exam_hiragana', { confusable: 1, word: 1 }))
  assert.ok(!passes('exam_hiragana', { confusable: 2 }), '总分够，但易混错了 2 个')
  assert.ok(passes('exam_kana_all', { confusable: 1, decode: 1 }))
  assert.ok(!passes('exam_kana_all', { confusable: 2 }), '易混 75%')
  assert.ok(!passes('exam_kana_all', { font: 3 }), '25/28 = 89.3%')
  assert.ok(passes('exam_skeleton', { two_step: 2 }))
  assert.ok(!passes('exam_skeleton', { two_step: 3 }), '12/15 = 80%')
  assert.ok(passes('exam_reading', { passage: 1 }))
  assert.ok(!passes('exam_reading', { passage: 2 }))

  const { results, evaluation } = sit('exam_hiragana')
  assert.deepEqual([evaluation.scorePercent, evaluation.weakItemIds.length], [100, 0])
  assert.equal(evaluateExamResult('exam_hiragana', results.slice(0, 20), NOW).passed, false, '没答的按错算')
  assert.equal(evaluateExamResult('exam_hiragana', results.slice(0, 12).flatMap((item) => [item, item]), NOW).passed, false, '重复提交不能凑数')
  assert.equal(evaluateExamResult('exam_hiragana', [], NOW).scorePercent, 0)
})

test('条件反射荣誉标：又快又准才给，不影响过关', () => {
  assert.equal(sit('exam_hiragana', {}, 1000).evaluation.reflexBadge, true)
  const slow = sit('exam_hiragana', {}, 1001).evaluation
  assert.deepEqual([slow.passed, slow.reflexBadge], [true, false])
  assert.equal(sit('exam_hiragana', { confusable: 4 }, 200).evaluation.reflexBadge, false, '乱点得快不算')
  assert.equal(sit('exam_kana_all', {}, 200).evaluation.reflexBadge, false)
})

test('考过即跳级：前面的站一并算过，直接进下一站', () => {
  const pass = (progress, examId) => applyExamOutcome(progress, examId, sit(examId).evaluation, NOW)
  const one = pass(fresh(), 'exam_hiragana')
  assert.deepEqual([one.exams.exam_hiragana.passed, one.exams.exam_hiragana.passedAt, one.exams.exam_hiragana.recheckDueAt, one.exams.exam_hiragana.bestScore], [true, NOW, NOW + 14 * DAY, 100])
  assert.equal(one.unlockedKanaGroupOrder, 12)
  assert.notEqual(nextLesson(one, balanced).track, 'hiragana')
  const lesson = plan({ mode: 'kana_group', groupId: 'k01' }, one)
  assert.equal(lesson.exercises[0].char, 'ハ')
  assert.equal(computeDashboardStats(one).currentStation.id, 'kana_all')

  const two = pass(fresh(), 'exam_kana_all')
  assert.equal(two.unlockedKanaGroupOrder, 22)
  const stats = computeDashboardStats(two)
  assert.deepEqual(stats.stations.map((station) => station.status), ['cleared', 'cleared', 'current', 'upcoming'])
  assert.deepEqual([stats.stations[0].lessonsDone, stats.stations[0].nextAction.kind], [0, 'done'], '跳级不虚报课数')
  assert.equal(stats.mastery.solid, 0, '跳级不虚报掌握')
  for (let i = 0; i < 6; i += 1) {
    const session = plan({ mode: 'recommended', seed: `skip${i}` }, two)
    assert.ok(session.exercises.length > 0 && session.exercises.every((exercise) => exercise.module !== 'kana'))
  }
  assert.equal(nextLesson(pass(two, 'exam_reading'), balanced), null)
})

test('没过不拦路：记下薄弱项，自动出 3 分钟补弱特训，做完就能重考', () => {
  const failing = { exam_hiragana: { font: 4 }, exam_kana_all: { decode: 3, confusable: 2 }, exam_skeleton: { two_step: 4 }, exam_reading: { passage: 3 } }
  for (const examId of EXAM_IDS) {
    const { evaluation } = sit(examId, failing[examId])
    assert.ok(!evaluation.passed && evaluation.weakItemIds.length > 0 && evaluation.weakSummaryZh.length > 5)
    let progress = applyExamOutcome(fresh(), examId, evaluation, NOW)
    assert.deepEqual([progress.exams[examId].passed, progress.exams[examId].weakItemIds, progress.exams[examId].recheckDueAt], [false, evaluation.weakItemIds, null])
    assert.ok(plan({ mode: 'recommended' }, progress).exercises.length > 0, '照样能接着学')

    const station = () => computeDashboardStats(progress).stations.find((entry) => entry.examId === examId)
    assert.deepEqual(station().nextAction.session, { mode: 'weakness_drill', examId })
    const drill = plan({ mode: 'weakness_drill', examId }, progress)
    assert.ok(drill.exercises.length >= 5 && drill.exercises.length <= 16, `${examId}: ${drill.exercises.length}`)
    drill.exercises.forEach(checkExercise)
    for (const exercise of drill.exercises) {
      if (examId === 'exam_reading') assert.ok(!EXAM_RESERVED_PASSAGE_IDS.includes(exercise.passageId), '补弱不能泄露毕业卷')
      else assert.ok(exercise.itemIds.some((id) => evaluation.weakItemIds.includes(id)), `${examId} ${exercise.id} 不在薄弱项里`)
      assert.ok(!exercise.sentenceId?.endsWith('_3'), '补弱不能泄露考试用的第 3 句')
    }
    progress = completeSession(progress, { seconds: 180, now: NOW + HOUR, weaknessDrillExamId: examId })
    assert.equal(station().nextAction.kind, 'exam')
    assert.ok(plan({ mode: 'weakness_drill', examId }).exercises.length > 0, '没考过也能练')
  }
})

test('14 天复查：到期提示，通过后这一站学过的都算稳了；没过不收回资格', () => {
  const ids = lessonIds('h01')
  const start = applyExamOutcome(withLevel(ids, 'next_day'), 'exam_hiragana', sit('exam_hiragana').evaluation, NOW)
  const station = (progress, now) => computeDashboardStats(progress, { now }).stations[0]
  assert.equal(station(start, NOW + 13 * DAY).recheck, 'scheduled')
  assert.equal(station(start, NOW + 14 * DAY).recheck, 'due')
  assert.equal(computeDashboardStats(start, { now: NOW + 14 * DAY }).nextAction.kind, 'recheck')

  const early = applyExamOutcome(start, 'exam_hiragana', sit('exam_hiragana').evaluation, NOW + DAY)
  assert.equal(early.exams.exam_hiragana.recheckDueAt, NOW + 14 * DAY, '提前重考不推迟复查')
  assert.equal(levelOf(early, ids[0]), 'next_day')

  const passed = applyExamOutcome(start, 'exam_hiragana', sit('exam_hiragana').evaluation, NOW + 15 * DAY)
  assert.ok(ids.every((id) => levelOf(passed, id) === 'solid'))
  assert.equal(levelOf(passed, kanaId('ぬ')), 'unseen', '没学过的不虚报')
  assert.equal(station(passed, NOW + 40 * DAY).recheck, 'passed')

  const failed = applyExamOutcome(start, 'exam_hiragana', sit('exam_hiragana', { font: 5 }).evaluation, NOW + 15 * DAY)
  assert.equal(failed.exams.exam_hiragana.passed, true)
  assert.equal(computeDashboardStats(failed, { now: NOW + 15 * DAY }).nextAction.kind, 'weakness_drill')
})

// ---------------------------------------------------------------- 统计

test('统计：只有能数出来的数字，没有覆盖率估算', () => {
  const start = computeDashboardStats(fresh())
  assert.ok(!JSON.stringify(start).includes('coverage') && !('milestones' in start))
  assert.deepEqual([start.kanaGroups.length, start.skeletonGroups.length, start.vocabBatches.length, start.readingLevels.length], [22, 10, 10, 4])
  assert.deepEqual([start.kanaGroups[0].status, start.kanaGroups[1].status], ['not_started', 'locked'])
  assert.deepEqual(start.stations.map((station) => station.status), ['current', 'upcoming', 'upcoming', 'upcoming'])
  assert.equal(start.stations.reduce((sum, station) => sum + station.lessonsTotal, 0), curriculumOf().length)
  assert.deepEqual(start.nextAction, { kind: 'lesson', labelZh: '开始第一课', session: { mode: 'recommended' } })
  assert.deepEqual([start.mastery.seen_today, start.mastery.next_day, start.mastery.solid], [0, 0, 0])

  const one = study(fresh(), plan({ mode: 'recommended' }), NOW).progress
  const after = computeDashboardStats(one)
  assert.deepEqual([after.stations[0].lessonsDone, after.mastery.seen_today, after.mastery.next_day], [1, 5, 0])

  const hiragana = withLevel(repo.moduleIds.kana.filter((id) => repo.kanaById.get(id).script === 'hiragana'), 'next_day')
  assert.equal(computeDashboardStats(hiragana).nextAction.kind, 'exam')
  assert.equal(suggestedExam(hiragana, balanced), 'exam_hiragana')
  assert.equal(suggestedExam(fresh(), balanced), null)

  const done = computeDashboardStats(withLevel(Object.values(repo.moduleIds).flat(), 'solid'))
  assert.ok([...done.kanaGroups, ...done.skeletonGroups, ...done.vocabBatches, ...done.readingLevels].every((unit) => unit.status === 'done'))
  assert.equal(done.mastery.solid, done.mastery.total)
  assert.equal(done.vocabTiers.core.solid, 371)
})

test('学前基准：同样 3 句，学之前的成绩只记一次', () => {
  const session = plan({ mode: 'baseline' })
  assert.deepEqual(session.exercises.map((exercise) => exercise.sentenceId), BASELINE_SENTENCE_IDS)
  assert.ok(session.exercises.every((exercise) => exercise.meaningStep))
  const answers = (...correct) => correct.map((value, i) => ({ sentenceId: BASELINE_SENTENCE_IDS[i], correct: value, answeredAt: NOW }))
  let progress = recordBaseline(fresh(), 'before', answers(false, true, false))
  progress = recordBaseline(progress, 'before', answers(true, true, true))
  progress = recordBaseline(progress, 'after', answers(true, true, true))
  assert.deepEqual(computeDashboardStats(progress).baseline, { beforeCorrect: 1, afterCorrect: 3, total: 3 })
})

// ---------------------------------------------------------------- 存储

test('存储：读写一致，坏存档不丢底稿，Node 下自动用内存', async () => {
  const progress = withLevel(repo.moduleIds.kana.slice(0, 3), 'next_day')
  const fallback = new LocalStorageProgressRepository()
  assert.equal(await fallback.load(), null)
  await fallback.save(progress)
  assert.deepEqual(await fallback.load(), progress)
  await fallback.clear()
  assert.equal(await fallback.load(), null)

  const store = createMemoryStore()
  store.setItem(PROGRESS_STORAGE_KEY, '{坏的')
  assert.equal(await new LocalStorageProgressRepository(store).load(), null)
  assert.equal(store.getItem(`${PROGRESS_STORAGE_KEY}.unreadable`), '{坏的')

  const partial = parseProgress(JSON.stringify({ ...progress, items: { ...progress.items, ghost: { level: 'solid' }, sk_001: { level: '???' } } }))
  assert.deepEqual(Object.keys(partial.items), Object.keys(progress.items))
  assert.equal(parseProgress('{"version":3,"items":{}}'), null)
})

test('导出再导入：完整还原，包括日期、考试、基准和热身队列', () => {
  let { progress } = study(fresh(), plan({ mode: 'recommended' }), NOW, (exercise) => exercise.phase !== 'checkout')
  progress = applyExamOutcome(progress, 'exam_hiragana', sit('exam_hiragana', { font: 1 }).evaluation, NOW)
  progress = applyExamOutcome(progress, 'exam_skeleton', sit('exam_skeleton', { two_step: 5 }).evaluation, NOW)
  progress = recordBaseline(progress, 'before', [{ sentenceId: BASELINE_SENTENCE_IDS[0], correct: false, answeredAt: NOW }])
  progress = completeSession(progress, { seconds: 60, now: onDay(1) })
  assert.ok(progress.priorityWarmupIds.length > 0 && progress.newLessonsSinceReview === 1)
  const imported = importProgressJson(exportProgressJson(progress))
  assert.deepEqual(imported, { ok: true, progress, droppedItems: 0 })
  assert.deepEqual(plan({ mode: 'recommended', now: onDay(2) }, imported.progress), plan({ mode: 'recommended', now: onDay(2) }, progress))
})

test('导入容错：坏文件给出中文原因，坏条目丢弃，改不出假掌握', () => {
  const good = JSON.parse(exportProgressJson(withLevel([kanaId('い'), kanaId('な')], 'next_day')))
  for (const raw of ['', '{', 'null', '[]', '"x"', '{"a":1}', JSON.stringify({ ...good, app: 'other' }), JSON.stringify({ ...good, schema: 99 }), JSON.stringify({ ...good, progress: null }), JSON.stringify({ ...good, progress: { version: 2, items: { ghost: {} } } })]) {
    const imported = importProgressJson(raw)
    assert.equal(imported.ok, false, raw.slice(0, 40))
    assert.ok(/[\u4e00-\u9fff]/.test(imported.errorZh))
  }
  const messy = structuredClone(good)
  messy.progress.items.ghost = { level: 'solid' }
  messy.progress.items[kanaId('い')] = { ...messy.progress.items[kanaId('い')], level: 'solid', distinctDays: ['2027-01-01', '2027-01-01', '2027-02-31', 7], seenCount: -5 }
  messy.progress.exams = { exam_hiragana: 'x', bogus: { passed: true } }
  messy.progress.newLessonsSinceReview = 'x'
  const imported = importProgressJson(`\uFEFF${JSON.stringify(messy)}`)
  assert.ok(imported.ok && imported.droppedItems === 1)
  assert.deepEqual([imported.progress.items[kanaId('い')].level, imported.progress.items[kanaId('い')].distinctDays, imported.progress.items[kanaId('い')].seenCount], ['next_day', ['2027-01-01'], 0])
  assert.deepEqual(imported.progress.exams, {})
  assert.equal(imported.progress.newLessonsSinceReview, 0)
  // 旧标准下三天就算稳了的，现在要跨满两周。
  const early = structuredClone(good)
  early.progress.items[kanaId('い')] = { ...early.progress.items[kanaId('い')], level: 'solid', distinctDays: ['2027-01-01', '2027-01-02', '2027-01-05'] }
  assert.equal(importProgressJson(JSON.stringify(early)).progress.items[kanaId('い')].level, 'next_day')
})

test('旧版存档自动升级：学过的保留，掌握从「今天认过」诚实地重新积累', () => {
  const old = (level, correctCount) => ({ module: 'kana', level, seenCount: 6, correctCount, wrongCount: 0, streak: 3, lastSeenAt: NOW, nextDueAt: NOW + DAY })
  const progress = parseProgress(JSON.stringify({
    version: 1, completedSessions: 7, totalStudySeconds: 900, unlockedKanaGroupOrder: 4, activePresetId: 'balanced_ladder', updatedAt: NOW,
    items: { [kanaId('い')]: old('mastered', 5), [kanaId('な')]: old('learning', 0) },
  }))
  assert.deepEqual([progress.version, progress.completedSessions, progress.unlockedKanaGroupOrder, progress.lastSessionAt], [2, 7, 4, NOW])
  assert.deepEqual([levelOf(progress, kanaId('い')), levelOf(progress, kanaId('な'))], ['seen_today', 'unseen'])
  assert.deepEqual(progress.items[kanaId('い')].distinctDays, [dayKey(NOW)])
  assert.equal(levelOf(applyExerciseResult(progress, result('kana_choice', kanaId('い'), onDay(1))), kanaId('い')), 'next_day')
})
