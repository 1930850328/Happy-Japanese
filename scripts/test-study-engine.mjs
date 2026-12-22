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
} = engine

const DAY = 86_400_000
const NOW = 1_800_000_000_000
const [balanced, sprint] = PRESETS
const fresh = () => createInitialProgress(NOW)
const plan = (options, progress = fresh(), preset = balanced, deps) => buildSessionPlan({ now: NOW, ...options }, progress, preset, deps)
const joined = (segments) => segments.map((segment) => segment.text).join('')
const kinds = (session) => session.exercises.map((exercise) => exercise.kind)
const kanaId = (char) => repo.kanaByChar.get(char).id

const ALL_KINDS = [
  'kana_intro', 'kana_choice', 'kana_font_hunt', 'kana_confusable_duel', 'kana_word_fill', 'kana_romaji_input', 'kana_word_sprint',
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
      ...createItemProgress(id, repo.moduleById.get(id)), level, seenCount: 5, correctCount: 5,
      lastSeenAt: NOW - DAY, nextDueAt: NOW + 5 * DAY, ...patch,
    }
  return progress
}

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
  assert.equal(repo.kanaByScript.size, 2)
  assert.equal([...repo.sentencesByPoint.values()].flat().length, repo.meta.counts.skeleton_sentences)
  assert.equal(repo.moduleById.size, repo.meta.kana_by_tier.core + repo.meta.counts.skeleton + repo.meta.counts.vocab + repo.meta.counts.reading)
})

test('注册表：恰好 15 个生成器，都有完整元数据，id 不能重复', () => {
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
    assert.ok(preset.review.maxRatio <= 0.3 && preset.review.maxCount <= 5)
  }
  assert.equal(getPreset('不存在').id, 'balanced_ladder')
})

test('假名：每个 core 假名 × 7 种题型的结构都正确', () => {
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
          assert.ok(exercise.mnemonicZh && exercise.sampleWords.length > 0, item.char)
          break
        case 'kana_choice':
          assert.equal(exercise.options.length, 4)
          break
        case 'kana_font_hunt': {
          assert.equal(exercise.cells.length, 12)
          assert.ok([3, 4].includes(exercise.targetIndexes.length))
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
  const hasWord = (char, pure) => repo.kana.words.some((word) => {
    const units = word.surface.match(/[ぁ-ゖァ-ヺー][ゃゅょぁぃぅぇぉャュョァィゥェォ]?/g) ?? []
    return units.includes(char) && word.surface.length > char.length && !(pure && (word.word_type === 'kanji_kana' || units.length < 2)) &&
      repo.groupOrder(word.group_id) <= repo.groupOrder(repo.kanaByChar.get(char).group_id)
  })
  const unexplained = missing.filter((key) => {
    const [id, char] = key.split(':')
    if (id === 'kana_romaji_input') return !['ー', 'っ', 'ッ'].includes(char)
    if (id === 'kana_confusable_duel') return repo.confusablesByChar.has(char)
    if (id === 'kana_word_fill') return hasWord(char, false)
    if (id === 'kana_word_sprint') return hasWord(char, true)
    return true
  })
  assert.deepEqual(unexplained, [])
  for (const id of repo.moduleIds.kana)
    assert.ok(['kana_romaji_input', 'kana_word_sprint'].some((kind) => !missing.includes(`${kind}:${repo.kanaById.get(id).char}`)), `${id} 没有硬证据题，永远无法掌握`)
})

test('kana_word_fill：遍历每个词的每个可挖位置，绝不挖汉字，也没有第二个正确答案', () => {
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
      assert.doesNotMatch(blank[0].text, /\p{Script=Han}/u)
      assert.ok(word.kana_target_chars.some((part) => part.includes(char)))
      assert.equal(exercise.cells.map((cell) => cell.text).join(''), word.surface)
      assert.equal(exercise.options.length, 4)
      if (word.word_type === 'kanji_kana') assert.equal(exercise.romaji, '', '汉字读音不能泄露')
      for (const option of exercise.options) {
        if (option.id === exercise.answerId) continue
        const filled = exercise.cells.map((cell) => (cell.isBlank ? option.text : cell.text)).join('')
        assert.ok(!repo.surfaces.has(filled), `${word.surface}: 选 ${option.text} 也成词 ${filled}`)
      }
    }
  }
  assert.ok(covered.size > 700, `只覆盖了 ${covered.size} 个词`)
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

    const check = generate('reading_spot_check', passage.id)
    checkExercise(check)
    assert.equal(joined(check.targetSegmentIndexes.map((index) => check.segments[index])), passage.check_evidence_span)
    assert.ok(check.segments.filter((segment) => segment.text.includes('／')).every((segment) => segment.lineBreak && !segment.clickable))
  }
})

/** 同一个学习项在一节课里，题型只能越来越难。 */
function checkLadder(session, preset) {
  const reached = new Map()
  for (const exercise of session.exercises) {
    checkExercise(exercise)
    if (exercise.kind === 'kana_word_sprint') continue
    const { minStage } = registry.forPreset(preset, exercise.module).find((generator) => generator.id === exercise.generatorId)
    const [id] = exercise.itemIds
    assert.ok(minStage >= (reached.get(id) ?? 0), `${id} 的 ${exercise.kind} 排反了`)
    reached.set(id, minStage)
  }
}

test('22 组假名 × 2 套方案：按掌握度换题型，难度不倒退', () => {
  const early = new Set(['kana_intro', 'kana_choice', 'kana_font_hunt', 'kana_confusable_duel', 'kana_word_fill'])
  const late = new Set(['kana_confusable_duel', 'kana_word_fill', 'kana_romaji_input', 'kana_word_sprint'])
  for (const group of repo.kana.groups) {
    const ids = repo.coreKanaByGroup.get(group.id).map((item) => item.id)
    for (const preset of PRESETS) {
      const session = plan({ mode: 'kana_group', groupId: group.id }, fresh(), preset)
      assert.ok(session.exercises.length >= 8, `${group.id}/${preset.id}: ${session.exercises.length}`)
      checkLadder(session, preset)
      const later = plan({ mode: 'kana_group', groupId: group.id }, withLevel(ids, 'familiar'), preset)
      assert.ok(later.exercises.length >= 5 && kinds(later).every((kind) => late.has(kind)), `${group.id}: ${kinds(later)}`)
      assert.ok(later.exercises.some((exercise) => exercise.isHardEvidence))
    }
    const first = kinds(plan({ mode: 'kana_group', groupId: group.id }))
    assert.equal(first[0], 'kana_intro')
    assert.ok(first.every((kind) => early.has(kind)))
  }
})

test('任意一组假名都能单独练任意题型', () => {
  for (const group of repo.kana.groups)
    for (const generator of registry.byModule('kana')) {
      const session = plan({ mode: 'kana_group', groupId: group.id, exerciseKind: generator.kind })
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
      assert.equal(session.exercises.length, preset.sessionSize)
      checkLadder(session, preset)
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
  assert.equal(session.exercises[3].promptZh, '寿司 = す□')
  assert.ok(session.exercises[8].lines.some((line) => line.folds.length > 0) && session.exercises[8].hints[1].available)
})

test('彩蛋：h03 起才有，且只用已解锁的假名', () => {
  assert.equal(plan({ mode: 'kana_group', groupId: 'h02' }).easterEgg, null)
  for (let order = 3; order <= 22; order += 1) {
    const egg = buildRealJapaneseEgg(repo, order, createRng(String(order)))
    assert.ok(egg && repo.groupOrder(repo.wordById.get(egg.wordId).group_id) <= order)
  }
  assert.ok(plan({ mode: 'kana_group', groupId: 'h03' }).easterEgg)
})

test('推荐模式：两套方案各模拟 80 天，题量 8–12、复习不超上限、不出没学过的假名', () => {
  for (const preset of PRESETS)
    for (const accuracy of [1, 0.75]) {
      const rng = createRng(`${preset.id}${accuracy}`)
      let progress = createInitialProgress(NOW, preset.id)
      let now = NOW
      const modules = new Set()
      for (let day = 0; day < 80; day += 1) {
        now += DAY
        const session = buildSessionPlan({ mode: 'recommended', now }, progress, preset)
        const size = session.exercises.length
        const reviews = session.exercises.filter((exercise) => exercise.role === 'review').length
        assert.ok(size >= 8 && size <= 12, `${preset.id} 第 ${day} 天 ${size} 题`)
        assert.ok(reviews <= 5 && reviews <= size * 0.3, `${preset.id} 第 ${day} 天复习 ${reviews}/${size}`)
        checkLadder(session, preset)
        for (const exercise of session.exercises) {
          modules.add(exercise.module)
          if (exercise.role === 'new' && exercise.module === 'reading')
            assert.ok(repo.groupOrder(repo.passageById.get(exercise.passageId).min_kana_group_id) <= progress.unlockedKanaGroupOrder)
          now += 5000
          progress = applyExerciseResult(progress, toExerciseResult(exercise, { correct: rng.next() < accuracy, answeredAt: now, rtMs: 900 }))
        }
        progress = completeSession(progress, { seconds: 180, now })
      }
      assert.deepEqual([...modules].sort(), ['kana', 'reading', 'skeleton', 'vocab'])
      assert.equal(progress.completedSessions, 80)
      assert.equal(progress.totalStudySeconds, 80 * 180)
      assert.ok(progress.unlockedKanaGroupOrder > 5)
    }
})

test('复习优先挑易混项', () => {
  const ids = ['h01', 'h02', 'h03', 'h04', 'h05', 'h06'].flatMap((group) => repo.coreKanaByGroup.get(group).map((item) => item.id))
  const progress = withLevel(ids, 'familiar', { nextDueAt: NOW - DAY })
  progress.unlockedKanaGroupOrder = 7
  const [first] = plan({ mode: 'recommended' }, progress).exercises
  assert.equal(first.role, 'review')
  const char = repo.kanaById.get(first.itemIds[0]).char
  assert.ok((repo.confusablesByChar.get(char) ?? []).some((entry) => repo.groupOrder(entry.unlock_group_id) <= 6), char)
})

test('同样的输入得到同样的会话，且不修改传入的进度', () => {
  const progress = withLevel(repo.moduleIds.kana.slice(0, 20), 'learning')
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
  assert.ok(b.includes('kana_romaji_input') && !a.includes('kana_romaji_input'))
})

test('可插拔：删掉一种题型、换上一种新题型都不用动编排器', () => {
  const without = createRegistry(registry.all.filter((generator) => generator.id !== 'kana_font_hunt'))
  const removed = plan({ mode: 'kana_group', groupId: 'h01' }, fresh(), balanced, { registry: without })
  assert.ok(removed.exercises.length >= 8 && !kinds(removed).includes('kana_font_hunt'))

  const original = registry.get('kana_choice')
  const custom = { ...original, id: 'kana_choice_v2', generate: (ctx) => ({ ...original.generate(ctx), generatorId: 'kana_choice_v2' }) }
  const preset = { ...balanced, sequences: { ...balanced.sequences, kana: ['kana_intro', 'kana_choice_v2'] } }
  const added = plan({ mode: 'kana_group', groupId: 'h01' }, fresh(), preset, { registry: createRegistry([...registry.all, custom]) })
  assert.ok(added.exercises.some((exercise) => exercise.generatorId === 'kana_choice_v2'))
})

// ---------------------------------------------------------------- 掌握度

const result = (generatorId, itemId, answeredAt, patch = {}) => {
  const { correct = true, hintUsed = false, rtMs = 1000 } = patch
  return { exerciseId: 'x', generatorId, module: registry.get(generatorId).module, hintUsed, answeredAt, items: [{ itemId, correct, rtMs }] }
}

test('晋升：只有无提示通过硬证据题才能到 mastered', () => {
  const id = kanaId('い')
  let progress = applyExerciseResult(fresh(), result('kana_intro', id, NOW))
  assert.equal(levelOf(progress, id), 'learning')
  assert.equal(progress.items[id].correctCount, 0)
  assert.equal(stageOf(progress.items[id]), 1)
  let now = NOW
  for (let i = 0; i < 10; i += 1) progress = applyExerciseResult(progress, result('kana_choice', id, (now += DAY)))
  assert.equal(levelOf(progress, id), 'familiar', '普通题答对再多也只到 familiar')
  assert.equal(progress.items[id].hardEvidencePassed, false)

  const hinted = applyExerciseResult(progress, result('kana_romaji_input', id, now + DAY, { hintUsed: true }))
  assert.equal(levelOf(hinted, id), 'familiar', '用了提示不升级')
  assert.equal(hinted.items[id].hintCount, 1)

  const passed = applyExerciseResult(progress, result('kana_romaji_input', id, now + DAY))
  assert.equal(levelOf(passed, id), 'mastered')
  assert.equal(passed.items[id].hardEvidencePassed, true)
})

test('四个模块都走得到 mastered，且至少经过 familiar', () => {
  for (const [generatorId, id] of [['kana_romaji_input', kanaId('す')], ['skeleton_evidence', 'sk_001'], ['vocab_false_friend_trap', 'v_ff_001'], ['vocab_hiragana_recall', 'v_hw_001'], ['vocab_katakana_decode', 'v_kt_001'], ['reading_spot_check', 'rd_101']]) {
    let progress = fresh()
    const path = []
    for (let i = 0; i < 5; i += 1) path.push(levelOf((progress = applyExerciseResult(progress, result(generatorId, id, NOW + i * 40 * DAY))), id))
    assert.ok(path.indexOf('familiar') > path.indexOf('learning') && path.indexOf('mastered') > path.indexOf('familiar'), `${generatorId}: ${path}`)
  }
})

test('降级：答错退一级、清连胜和硬证据，10 分钟后就复现', () => {
  const id = kanaId('す')
  let progress = withLevel([id], 'mastered', { streak: 6, hardEvidencePassed: true })
  progress = applyExerciseResult(progress, result('kana_choice', id, NOW, { correct: false }))
  const item = progress.items[id]
  assert.deepEqual([item.level, item.streak, item.hardEvidencePassed, item.wrongCount], ['familiar', 0, false, 1])
  assert.equal(item.nextDueAt, NOW + 10 * 60_000)
  progress = applyExerciseResult(progress, result('kana_choice', id, NOW + 1, { correct: false }))
  assert.equal(levelOf(progress, id), 'learning')
  progress = applyExerciseResult(progress, result('kana_choice', id, NOW + 2, { correct: false }))
  assert.equal(levelOf(progress, id), 'learning', '见过的内容不会退回 unseen')
})

test('间隔：到期答对才依次拉长 1→3→7→15→30→30；没到期反复刷不加长', () => {
  const id = kanaId('な')
  let progress = fresh()
  let now = NOW
  const gaps = []
  for (let i = 0; i < 6; i += 1) {
    progress = applyExerciseResult(progress, result('kana_choice', id, now))
    gaps.push((progress.items[id].nextDueAt - now) / DAY)
    now = progress.items[id].nextDueAt
  }
  assert.deepEqual(gaps, [1, 3, 7, 15, 30, 30])

  let crammed = fresh()
  for (let i = 0; i < 8; i += 1) crammed = applyExerciseResult(crammed, result('kana_choice', id, NOW + i * 1000))
  assert.equal(crammed.items[id].nextDueAt - crammed.items[id].lastSeenAt, DAY)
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
  const after = applyExerciseResult(withLevel(exercise.itemIds, 'mastered', { streak: 5 }), sprintResult)
  for (const itemId of exercise.itemIds) assert.equal(levelOf(after, itemId), itemId === id ? 'familiar' : 'mastered')
})

test('一组假名大半学稳后，自动开放下一组', () => {
  const ids = repo.coreKanaByGroup.get('h01').map((item) => item.id)
  let progress = withLevel(ids.slice(0, 5), 'familiar')
  progress = applyExerciseResult(progress, result('kana_choice', ids[5], NOW))
  assert.equal(progress.unlockedKanaGroupOrder, 1)
  progress = applyExerciseResult(progress, result('kana_choice', ids[5], NOW + DAY))
  assert.equal(progress.unlockedKanaGroupOrder, 2)
})

// ---------------------------------------------------------------- 统计

test('统计：覆盖率从 31% 单调平滑升到 96%，单元数量正确', () => {
  const start = computeDashboardStats(fresh())
  assert.equal(start.coveragePercent, 31)
  assert.deepEqual([start.kanaGroups.length, start.skeletonGroups.length, start.vocabBatches.length, start.readingLevels.length], [22, 10, 10, 4])
  assert.equal(start.kanaGroups[0].status, 'not_started')
  assert.equal(start.kanaGroups[1].status, 'locked')
  assert.equal(start.currentMilestone.id, 'start')

  const order = [...repo.moduleIds.skeleton, ...repo.moduleIds.vocab]
  const progress = fresh()
  let last = 31
  order.forEach((id, index) => {
    progress.items[id] = { ...createItemProgress(id, repo.moduleById.get(id)), level: 'mastered' }
    if (index % 20 !== 0 && index !== order.length - 1) return
    const { coveragePercent } = computeDashboardStats(progress)
    assert.ok(coveragePercent >= last && coveragePercent - last < 15, `${index}: ${last} → ${coveragePercent}`)
    last = coveragePercent
  })
  assert.equal(last, 96)

  const levels = ['learning', 'familiar', 'mastered'].map((level) => computeDashboardStats(withLevel(repo.moduleIds.vocab, level)).coveragePercent)
  assert.ok(31 < levels[0] && levels[0] < levels[1] && levels[1] < levels[2])

  const done = computeDashboardStats(withLevel([...repo.moduleById.keys()], 'mastered'))
  assert.equal(done.currentMilestone.id, 'raw')
  assert.equal(done.nextMilestone, null)
  assert.ok([...done.kanaGroups, ...done.skeletonGroups, ...done.vocabBatches, ...done.readingLevels].every((unit) => unit.status === 'done'))
  assert.equal(done.modules.vocab.mastered, repo.meta.counts.vocab)
})

// ---------------------------------------------------------------- 存储

test('存储：读写一致，坏存档不丢底稿，Node 下自动用内存', async () => {
  const progress = withLevel(repo.moduleIds.kana.slice(0, 3), 'familiar')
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

  const partial = parseProgress(JSON.stringify({ ...progress, items: { ...progress.items, ghost: { level: 'mastered' }, sk_001: { level: '???' } } }))
  assert.deepEqual(Object.keys(partial.items), Object.keys(progress.items))
  assert.equal(parseProgress('{"version":2,"items":{}}'), null)
})
