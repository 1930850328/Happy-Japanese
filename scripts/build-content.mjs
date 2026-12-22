#!/usr/bin/env node
/**
 * 课程内容构建管线：content/*.csv → 全量静态校验 → src/generated/content/。
 *
 *   node ./scripts/build-content.mjs           # 校验并生成
 *   node ./scripts/build-content.mjs --check   # 只校验，不写文件
 *
 * content/*.csv 是唯一数据源，只存「教什么」，不存题型和组件。
 * 任何一条校验不通过：打印全部问题，以退出码 1 结束，不写任何产物。
 * 产物不含时间戳，内容不变则输出逐字节不变。
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const contentDir = join(root, 'content')
const outDir = join(root, 'src/generated/content')
const checkOnly = process.argv.includes('--check')

// ---------------------------------------------------------------- 表结构

const SCRIPTS = ['hiragana', 'katakana']
const WORD_TYPES = ['pure_kana', 'loanword', 'kanji_kana', 'kana_native']
const VOCAB_CATEGORIES = ['hiragana_word', 'katakana_word', 'kanji_false_friend', 'kana_written_kanji']
const GENRES = ['tweet', 'chat', 'manga', 'game', 'sign', 'short_essay']

/** optional：允许留空；list：按 | 拆成数组；int：转整数；bool：yes/no；enums：枚举。未列入 optional 的列一律必填。 */
const TABLES = {
  kana_groups: {
    columns: 'id,script,order_no,title_zh,base_chars,unlock_variants,unlock_confusable_ids,milestone_note_zh',
    optional: ['base_chars', 'unlock_variants', 'unlock_confusable_ids'],
    list: ['base_chars', 'unlock_variants', 'unlock_confusable_ids'],
    int: ['order_no'],
    enums: { script: SCRIPTS },
  },
  kana: {
    columns:
      'id,char,script,category,tier,romaji,accepted_romaji,pair_char,base_char,origin_kanji,origin_type,mnemonic_zh,mnemonic_strength,group_id,note',
    optional: ['pair_char', 'origin_kanji', 'note'],
    list: ['accepted_romaji'],
    enums: {
      script: SCRIPTS,
      category: ['base', 'dakuon', 'handakuon', 'sokuon', 'chouon', 'youon', 'gairaion'],
      tier: ['core', 'rare'],
      origin_type: ['cursive', 'component', 'derived', 'symbol'],
      mnemonic_strength: ['strong', 'medium', 'weak'],
    },
  },
  kana_words: {
    columns:
      'id,surface,reading_kana,romaji,meaning_zh,word_type,english_origin,group_id,kana_target_chars,usage_tier,note',
    optional: ['english_origin', 'note'],
    list: ['kana_target_chars'],
    enums: { word_type: WORD_TYPES, usage_tier: ['top', 'common'] },
  },
  kana_confusables: {
    columns: 'id,script,members,unlock_group_id,distinguish_tip_zh,contrast_examples',
    list: ['members', 'contrast_examples'],
    enums: { script: [...SCRIPTS, 'kanji_lookalike'] },
  },
  kana_rules: {
    columns: 'id,order_no,title_zh,unlock_group_id,explanation_zh,examples,pitfall_zh',
    list: ['examples'],
    int: ['order_no'],
  },
  skeleton: {
    columns:
      'id,group_no,group_title_zh,category,pattern,plain_zh,contrast_pair,contrast_explain_zh,kanji_trap_note_zh',
    optional: ['kanji_trap_note_zh'],
    list: ['contrast_pair'],
    int: ['group_no'],
    enums: { category: ['particle', 'ending', 'contraction', 'modifier'] },
  },
  skeleton_sentences: {
    columns:
      'id,skeleton_id,ja,zh,question_zh,answer_zh,evidence_span,kanji_only_trap_zh,contrast_ja,contrast_zh,min_kana_group_id',
    optional: ['kanji_only_trap_zh'],
  },
  vocab: {
    columns:
      'id,batch_no,surface,reading_kana,romaji,category,meaning_zh,clue_zh,example_ja,example_zh,min_kana_group_id',
    optional: ['clue_zh', 'example_ja', 'example_zh'],
    int: ['batch_no'],
    enums: { category: VOCAB_CATEGORIES },
  },
  reading: {
    columns:
      'id,level,genre,title_zh,ja,restored_ja,modifier_fold_target,zh,check_question_zh,check_answer_zh,check_evidence_span,min_kana_group_id,source_tag',
    optional: ['restored_ja', 'modifier_fold_target'],
    list: ['modifier_fold_target'],
    int: ['level'],
    enums: { genre: GENRES },
  },
  sources: {
    columns: 'id,name,genre,commercial_ok,license_condition,recommended_level,url',
    int: ['recommended_level'],
    bool: ['commercial_ok'],
    enums: { genre: GENRES },
  },
}

// ---------------------------------------------------------------- 错误收集

const errors = []
const fail = (where, message) => errors.push(`[${where}] ${message}`)
const check = (condition, where, message) => {
  if (!condition) fail(where, message)
  return Boolean(condition)
}

// ---------------------------------------------------------------- RFC 4180

/** 严格状态机。返回 [{ line, fields }]；语法错误直接抛出并带行号。 */
export function parseCsv(text) {
  const records = []
  let fields = []
  let field = ''
  let state = 'start' // start | plain | quoted | closed
  let line = 1
  let recordLine = 1

  const endField = () => {
    fields.push(field)
    field = ''
    state = 'start'
  }
  const endRecord = () => {
    endField()
    records.push({ line: recordLine, fields })
    fields = []
  }

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (state === 'quoted') {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 1
        } else state = 'closed'
      } else {
        if (char === '\n') line += 1
        field += char
      }
      continue
    }
    if (char === ',') endField()
    else if (char === '\n' || (char === '\r' && text[i + 1] === '\n')) {
      if (char === '\r') i += 1
      endRecord()
      line += 1
      recordLine = line
    } else if (state === 'closed') throw new Error(`第 ${line} 行：结束引号后面出现多余字符 ${JSON.stringify(char)}`)
    else if (char === '"') {
      if (state !== 'start') throw new Error(`第 ${line} 行：未加引号的字段里出现双引号`)
      state = 'quoted'
    } else {
      field += char
      state = 'plain'
    }
  }
  if (state === 'quoted') throw new Error(`第 ${recordLine} 行：引号没有闭合`)
  if (fields.length > 0 || state !== 'start') endRecord()
  return records
}

async function loadTable(name, schema) {
  const file = `${name}.csv`
  let text
  try {
    const bytes = await readFile(join(contentDir, file))
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch (error) {
    fail(file, `无法读取（文件缺失或不是合法 UTF-8）：${error.message}`)
    return []
  }
  if (text.startsWith('\uFEFF')) fail(file, '不允许带 BOM')

  let records
  try {
    records = parseCsv(text)
  } catch (error) {
    fail(file, error.message)
    return []
  }

  const columns = schema.columns.split(',')
  const header = records.shift()?.fields ?? []
  if (!check(header.join(',') === schema.columns, file, `表头应为 ${schema.columns}，实际为 ${header.join(',')}`)) return []
  check(records.length > 0, file, '没有数据行')

  const rows = []
  for (const { line, fields } of records) {
    const where = `${file}:${line}`
    if (!check(fields.length === columns.length, where, `应有 ${columns.length} 列，实际 ${fields.length} 列`)) continue
    const row = {}
    columns.forEach((column, index) => {
      const raw = fields[index]
      check(!/[\r\n]/.test(raw), where, `${column} 含换行`)
      check(raw === raw.trim(), where, `${column} 首尾有空白`)
      check(raw !== '' || schema.optional?.includes(column), where, `${column} 不能为空`)
      if (raw !== '' && schema.enums?.[column])
        check(schema.enums[column].includes(raw), where, `${column}=${raw} 不在枚举内`)
      if (schema.list?.includes(column)) {
        const items = raw === '' ? [] : raw.split('|')
        check(items.every((item) => item !== '' && item === item.trim()), where, `${column} 的 | 分隔列表里有空项或空白`)
        row[column] = items
      } else if (schema.int?.includes(column)) {
        check(/^\d+$/.test(raw), where, `${column}=${raw} 不是整数`)
        row[column] = Number(raw)
      } else if (schema.bool?.includes(column)) {
        check(raw === 'yes' || raw === 'no', where, `${column} 只能是 yes 或 no`)
        row[column] = raw === 'yes'
      } else row[column] = raw
    })
    rows.push(row)
  }
  return rows
}

const names = Object.keys(TABLES)
const loaded = await Promise.all(names.map((name) => loadTable(name, TABLES[name])))
const tables = Object.fromEntries(names.map((name, index) => [name, loaded[index]]))

/** 结构坏了就没必要做语义校验，否则会淹没真正的原因。 */
function exitIfFailed(stage) {
  if (errors.length === 0) return
  console.error(`✗ 内容校验失败（${stage}），共 ${errors.length} 处：`)
  for (const message of errors.slice(0, 80)) console.error(`  - ${message}`)
  if (errors.length > 80) console.error(`  … 另有 ${errors.length - 80} 处`)
  process.exit(1)
}
exitIfFailed('文件与字段')

// ---------------------------------------------------------------- 校验 1：主键全局唯一

const owners = new Map()
for (const name of names) {
  for (const row of tables[name]) {
    check(/^[a-z0-9_]+$/.test(row.id), name, `id 格式不合法：${row.id}`)
    check(!owners.has(row.id), name, `id 重复：${row.id}（已在 ${owners.get(row.id)} 出现）`)
    owners.set(row.id, name)
  }
}

// ---------------------------------------------------------------- 假名工具

const groupOrder = new Map(tables.kana_groups.map((group) => [group.id, group.order_no]))
const kanaByChar = new Map(tables.kana.map((item) => [item.char, item]))
const KANA_CHAR = /[ぁ-ゖァ-ヺー]/
const KANA_ONLY = /^[ぁ-ゖァ-ヺー]+$/
const SMALL_KANA = /[ゃゅょぁぃぅぇぉャュョァィゥェォ]/

/** 把文本拆成教学单位：きゃ、ファ 这类组合算一个单位；非假名字符忽略。 */
function kanaUnits(text) {
  const units = []
  for (let i = 0; i < text.length; i += 1) {
    if (!KANA_CHAR.test(text[i])) continue
    if (i + 1 < text.length && SMALL_KANA.test(text[i + 1])) {
      units.push(text.slice(i, i + 2))
      i += 1
    } else units.push(text[i])
  }
  return units
}

const orderOfUnit = (unit) => groupOrder.get(kanaByChar.get(unit)?.group_id)

/** text 中每个假名都必须在 groupId 及之前解锁。 */
function checkUnlocked(text, groupId, where, label) {
  const limit = groupOrder.get(groupId)
  if (!check(limit !== undefined, where, `不存在的假名组 ${groupId}`)) return
  for (const unit of new Set(kanaUnits(text))) {
    const order = orderOfUnit(unit)
    if (order === undefined) fail(where, `${label}「${text}」含 kana.csv 未收录的假名 ${unit}`)
    else check(order <= limit, where, `${label}「${text}」中的 ${unit} 要到 ${kanaByChar.get(unit).group_id} 才解锁，超出 ${groupId}`)
  }
}

// ---------------------------------------------------------------- 校验 2：假名表与分组

const HIRAGANA_46 = [...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん']
const KATAKANA_46 = [...'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン']
const expectedGroups = ['h', 'k'].flatMap((prefix) =>
  Array.from({ length: 11 }, (_, index) => `${prefix}${String(index + 1).padStart(2, '0')}`),
)
check(tables.kana_groups.map((group) => group.id).join() === expectedGroups.join(), 'kana_groups', '必须依次为 h01..h11、k01..k11')
tables.kana_groups.forEach((group, index) => check(group.order_no === index + 1, group.id, `order_no 应为 ${index + 1}`))
check(kanaByChar.size === tables.kana.length, 'kana', 'char 有重复')

for (const [script, chars] of [['hiragana', HIRAGANA_46], ['katakana', KATAKANA_46]]) {
  const actual = tables.kana.filter((item) => item.script === script && item.category === 'base').map((item) => item.char)
  const missing = chars.filter((char) => !actual.includes(char))
  const extra = actual.filter((char) => !chars.includes(char))
  check(missing.length === 0 && extra.length === 0, 'kana', `${script} 基础字应恰为 46 个；缺少 ${missing.join('') || '无'}，多出 ${extra.join('') || '无'}`)
}
for (const [category, count] of [['dakuon', 40], ['handakuon', 10], ['sokuon', 2], ['chouon', 1]]) {
  const actual = tables.kana.filter((item) => item.category === category).length
  check(actual === count, 'kana', `${category} 应有 ${count} 条，实际 ${actual} 条`)
}
check(kanaByChar.get('ー')?.romaji === 'PROLONG', 'kana', 'ー 的 romaji 必须是 PROLONG')

for (const item of tables.kana) {
  check(groupOrder.has(item.group_id), item.id, `不存在的假名组 ${item.group_id}`)
  check(item.char === 'ー' || /^[a-z]+$/.test(item.romaji), item.id, `romaji 只能是小写字母：${item.romaji}`)
  check(item.accepted_romaji.includes(item.romaji), item.id, 'accepted_romaji 必须包含 romaji')
  check(item.pair_char === '' || kanaByChar.has(item.pair_char), item.id, `pair_char ${item.pair_char} 不存在`)
  check(kanaByChar.has(item.base_char), item.id, `base_char ${item.base_char} 不存在`)
  if (item.category === 'base') check(item.origin_kanji !== '', item.id, '基础假名必须有 origin_kanji')
  const group = tables.kana_groups.find((entry) => entry.id === item.group_id)
  check(group?.script === item.script, item.id, `与所在组 ${item.group_id} 的 script 不一致`)
}
for (const group of tables.kana_groups) {
  for (const char of [...group.base_chars, ...group.unlock_variants])
    check(kanaByChar.get(char)?.group_id === group.id, group.id, `${char} 在 kana.csv 中不属于本组`)
  const listed = new Set([...group.base_chars, ...group.unlock_variants])
  for (const item of tables.kana)
    if (item.group_id === group.id && item.tier === 'core') check(listed.has(item.char), group.id, `漏列 core 假名 ${item.char}`)
  const expected = tables.kana_confusables.filter((entry) => entry.unlock_group_id === group.id).map((entry) => entry.id)
  check(expected.join() === group.unlock_confusable_ids.join(), group.id, `unlock_confusable_ids 应为 ${expected.join('|')}`)
}

// ---------------------------------------------------------------- 校验 3：假名词零超纲

const coverage = new Map()
const surfaces = new Set()
for (const word of tables.kana_words) {
  const where = `kana_words ${word.id}`
  check(!surfaces.has(word.surface), where, `surface 重复：${word.surface}`)
  surfaces.add(word.surface)
  checkUnlocked(word.surface, word.group_id, where, '词')
  check(KANA_ONLY.test(word.reading_kana), where, 'reading_kana 只能含假名')
  check(/^[a-z' ]+$/.test(word.romaji), where, `romaji 不合法：${word.romaji}`)
  const hasKanji = /\p{Script=Han}/u.test(word.surface)
  check(hasKanji === (word.word_type === 'kanji_kana'), where, `word_type=${word.word_type} 与写法「${word.surface}」不符`)
  if (word.word_type === 'kanji_kana') {
    check(word.kana_target_chars.every((part) => KANA_ONLY.test(part)), where, 'kana_target_chars 只能含假名（不考汉字读音）')
    const runs = word.surface.match(/[ぁ-ゖァ-ヺー]+/g) ?? []
    check(runs.join('|') === word.kana_target_chars.join('|'), where, `kana_target_chars 应为 ${runs.join('|')}`)
  } else check(word.kana_target_chars.join('') === word.surface, where, 'kana_target_chars 应等于 surface')
  if (word.word_type === 'loanword') check(word.english_origin !== '', where, '外来语必须填 english_origin')
  for (const unit of new Set([...word.surface])) coverage.set(unit, (coverage.get(unit) ?? 0) + 1)
}
for (const item of tables.kana)
  if (item.category === 'base' && item.tier === 'core')
    check((coverage.get(item.char) ?? 0) >= 3, 'kana_words', `${item.char} 只在 ${coverage.get(item.char) ?? 0} 个词中出现，至少要 3 个`)

// ---------------------------------------------------------------- 校验 4：易混组隔组

for (const entry of tables.kana_confusables) {
  const where = `kana_confusables ${entry.id}`
  check(entry.members.length >= 2, where, '至少要有两个成员')
  const unlock = groupOrder.get(entry.unlock_group_id)
  if (!check(unlock !== undefined, where, `不存在的假名组 ${entry.unlock_group_id}`)) continue
  const units = entry.members.flatMap(kanaUnits)
  check(units.length > 0, where, '没有假名成员')
  for (const unit of units) {
    const order = orderOfUnit(unit)
    if (check(order !== undefined, where, `未收录的假名 ${unit}`))
      check(unlock >= order, where, `解锁组 ${entry.unlock_group_id} 早于 ${unit} 的 ${kanaByChar.get(unit).group_id}`)
  }
  if (entry.script === 'kanji_lookalike') continue
  const singles = entry.members.filter((member) => kanaByChar.has(member))
  for (const member of singles)
    check(kanaByChar.get(member).script === entry.script, where, `${member} 不是 ${entry.script}`)
  for (let i = 0; i < singles.length; i += 1)
    for (let j = i + 1; j < singles.length; j += 1) {
      const gap = Math.abs(orderOfUnit(singles[i]) - orderOfUnit(singles[j]))
      check(gap >= 2, where, `${singles[i]} 和 ${singles[j]} 之间必须至少隔 1 组`)
    }
}

for (const rule of tables.kana_rules) checkUnlocked(rule.examples.join(' '), rule.unlock_group_id, `kana_rules ${rule.id}`, '例子')

// ---------------------------------------------------------------- 校验 5：骨架与证据句

const JARGON = /五段|一段动词|上一段|下一段|サ变|カ变|连用形|连体形|终止形|未然形|假定形|活用|接续助词|格助词/
const pointIds = new Set(tables.skeleton.map((point) => point.id))
const perPoint = new Map()
for (const point of tables.skeleton) {
  check(point.contrast_pair.length === 2, point.id, 'contrast_pair 必须恰好两项')
  for (const key of ['pattern', 'plain_zh', 'contrast_explain_zh', 'kanji_trap_note_zh'])
    check(!JARGON.test(point[key]), point.id, `${key} 出现学术术语`)
}
for (const sentence of tables.skeleton_sentences) {
  const where = `skeleton_sentences ${sentence.id}`
  check(pointIds.has(sentence.skeleton_id), where, `skeleton_id ${sentence.skeleton_id} 不存在`)
  check(sentence.ja.includes(sentence.evidence_span), where, `evidence_span「${sentence.evidence_span}」不是 ja 的子串`)
  check(sentence.ja.split(sentence.evidence_span).length === 2, where, 'evidence_span 在 ja 中出现多次，点击判定会有歧义')
  checkUnlocked(sentence.ja + sentence.contrast_ja, sentence.min_kana_group_id, where, '例句')
  perPoint.set(sentence.skeleton_id, (perPoint.get(sentence.skeleton_id) ?? 0) + 1)
}
for (const id of pointIds) check(perPoint.get(id) === 3, id, `应有 3 句例句，实际 ${perPoint.get(id) ?? 0} 句`)

// ---------------------------------------------------------------- 校验 6：短文

const sourceIds = new Set(tables.sources.map((source) => source.id))
const passages = tables.reading.map((passage) => {
  const where = `reading ${passage.id}`
  check(passage.level >= 1 && passage.level <= 4, where, `level=${passage.level} 应为 1..4`)
  check(passage.ja.includes(passage.check_evidence_span), where, `check_evidence_span「${passage.check_evidence_span}」不是 ja 的子串`)
  check(passage.ja.split(passage.check_evidence_span).length === 2, where, 'check_evidence_span 在 ja 中出现多次，点击判定会有歧义')
  check(passage.level < 3 || passage.restored_ja !== '', where, 'Level 3、4 必须填写 restored_ja')
  check(passage.source_tag === 'original' || sourceIds.has(passage.source_tag), where, `source_tag ${passage.source_tag} 不存在`)
  checkUnlocked(passage.ja, passage.min_kana_group_id, where, '短文')
  const folds = passage.modifier_fold_target.map((target) => {
    const [phrase = '', head = '', ...rest] = target.split('=>')
    check(phrase !== '' && head !== '' && rest.length === 0, where, `modifier_fold_target 格式应为「修饰短语=>核心名词」：${target}`)
    check(passage.ja.includes(phrase), where, `折叠短语「${phrase}」不是 ja 的子串`)
    check(phrase.endsWith(head) && phrase !== head, where, `核心名词「${head}」必须是「${phrase}」的后缀`)
    return { phrase, head }
  })
  return { ...passage, modifier_fold_target: folds }
})
for (const source of tables.sources) check(/^https:\/\//.test(source.url), source.id, 'url 必须是 https 链接')

// ---------------------------------------------------------------- 校验 7：词表

const vocabSurfaces = new Set()
for (const item of tables.vocab) {
  const where = `vocab ${item.id}`
  check(!vocabSurfaces.has(item.surface), where, `surface 重复：${item.surface}`)
  vocabSurfaces.add(item.surface)
  check(item.batch_no >= 1 && item.batch_no <= 10, where, `batch_no=${item.batch_no} 应为 1..10`)
  check(KANA_ONLY.test(item.reading_kana), where, 'reading_kana 只能含假名')
  check(/^[a-z' ]+$/.test(item.romaji), where, `romaji 不合法：${item.romaji}`)
  check((item.example_ja === '') === (item.example_zh === ''), where, '例句和译文必须成对出现')
  if (item.batch_no <= 4 || item.category === 'kanji_false_friend') check(item.example_ja !== '', where, '缺少例句')
  if (item.category !== 'hiragana_word') check(item.clue_zh !== '', where, `${item.category} 必须填写 clue_zh`)
  if (item.category === 'hiragana_word') check(/^[ぁ-ゖー]+$/.test(item.surface), where, 'hiragana_word 只能是平假名')
  if (item.category === 'kanji_false_friend') {
    check(/\p{Script=Han}/u.test(item.surface), where, '假朋友词必须含汉字')
    check(item.clue_zh.startsWith('中文直觉误解：'), where, 'clue_zh 应以「中文直觉误解：」开头')
  }
  checkUnlocked(item.surface + item.example_ja, item.min_kana_group_id, where, '词与例句')
}

// ---------------------------------------------------------------- 规模下限

const countBy = (rows, key) => {
  const result = {}
  for (const row of rows) result[row[key]] = (result[row[key]] ?? 0) + 1
  return result
}
const trapCount = tables.skeleton_sentences.filter((sentence) => sentence.kanji_only_trap_zh !== '').length
const foldCount = passages.filter((passage) => passage.modifier_fold_target.length > 0).length
const vocabByCategory = countBy(tables.vocab, 'category')
for (const [label, actual, minimum] of [
  ['kana_words', tables.kana_words.length, 550],
  ['kana_confusables', tables.kana_confusables.length, 65],
  ['kana_rules', tables.kana_rules.length, 13],
  ['skeleton', tables.skeleton.length, 100],
  ['含 kanji_only_trap_zh 的例句', trapCount, 80],
  ['vocab', tables.vocab.length, 1200],
  ['vocab hiragana_word', vocabByCategory.hiragana_word ?? 0, 500],
  ['vocab katakana_word', vocabByCategory.katakana_word ?? 0, 450],
  ['vocab kanji_false_friend', vocabByCategory.kanji_false_friend ?? 0, 220],
  ['vocab kana_written_kanji', vocabByCategory.kana_written_kanji ?? 0, 120],
  ['vocab 前 4 批', tables.vocab.filter((item) => item.batch_no <= 4).length, 500],
  ['reading', passages.length, 60],
  ['含 modifier_fold_target 的短文', foldCount, 25],
  ['sources', tables.sources.length, 6],
])
  check(actual >= minimum, '规模', `${label} 至少 ${minimum} 条，实际 ${actual} 条`)

exitIfFailed('内容')

// ---------------------------------------------------------------- 输出

const union = (values) => values.map((value) => `'${value}'`).join(' | ')
const typesSource = `// 由 scripts/build-content.mjs 自动生成，请勿手改。字段名与 content/*.csv 表头一致。

export type KanaScript = ${union(SCRIPTS)}
export type KanaCategory = ${union(TABLES.kana.enums.category)}
/** core：主线必修；rare：极低频，只放图鉴。 */
export type KanaTier = ${union(TABLES.kana.enums.tier)}
/** cursive：整字草书；component：取汉字的一部分；derived：由基础假名变来；symbol：符号。 */
export type KanaOriginType = ${union(TABLES.kana.enums.origin_type)}
export type MnemonicStrength = ${union(TABLES.kana.enums.mnemonic_strength)}
/** pure_kana：平假名词；loanword：外来语；kanji_kana：汉字夹假名；kana_native：习惯写成片假名的日语固有词。 */
export type KanaWordType = ${union(WORD_TYPES)}
/** top：见于高频词表；common：常用但不在其中。 */
export type UsageTier = ${union(TABLES.kana_words.enums.usage_tier)}
export type ConfusableScript = ${union(TABLES.kana_confusables.enums.script)}
export type SkeletonCategory = ${union(TABLES.skeleton.enums.category)}
export type VocabCategory = ${union(VOCAB_CATEGORIES)}
export type ReadingGenre = ${union(GENRES)}
export type ReadingLevel = 1 | 2 | 3 | 4

export interface KanaGroup {
  id: string
  script: KanaScript
  /** 全局解锁顺序 1..22，先平假名后片假名。 */
  order_no: number
  title_zh: string
  base_chars: string[]
  unlock_variants: string[]
  unlock_confusable_ids: string[]
  milestone_note_zh: string
}

export interface KanaItem {
  id: string
  char: string
  script: KanaScript
  category: KanaCategory
  tier: KanaTier
  /** 长音符号 ー 固定为 'PROLONG'，不是可朗读的罗马字。 */
  romaji: string
  accepted_romaji: string[]
  /** 另一套假名里的对应字；没有则为空串。 */
  pair_char: string
  base_char: string
  origin_kanji: string
  origin_type: KanaOriginType
  mnemonic_zh: string
  mnemonic_strength: MnemonicStrength
  group_id: string
  note: string
}

export interface KanaWord {
  id: string
  surface: string
  reading_kana: string
  romaji: string
  meaning_zh: string
  word_type: KanaWordType
  english_origin: string
  group_id: string
  /** 要考的假名片段。kanji_kana 词只含假名部分，汉字读音不考。 */
  kana_target_chars: string[]
  usage_tier: UsageTier
  note: string
}

export interface KanaConfusable {
  id: string
  script: ConfusableScript
  members: string[]
  unlock_group_id: string
  distinguish_tip_zh: string
  contrast_examples: string[]
}

export interface KanaRule {
  id: string
  order_no: number
  title_zh: string
  unlock_group_id: string
  explanation_zh: string
  examples: string[]
  pitfall_zh: string
}

export interface SkeletonPoint {
  id: string
  group_no: number
  group_title_zh: string
  category: SkeletonCategory
  pattern: string
  plain_zh: string
  contrast_pair: [string, string]
  contrast_explain_zh: string
  kanji_trap_note_zh: string
}

export interface SkeletonSentence {
  id: string
  skeleton_id: string
  ja: string
  zh: string
  question_zh: string
  answer_zh: string
  /** ja 的连续子串，且在 ja 中只出现一次。 */
  evidence_span: string
  kanji_only_trap_zh: string
  contrast_ja: string
  contrast_zh: string
  min_kana_group_id: string
}

export interface VocabItem {
  id: string
  batch_no: number
  surface: string
  reading_kana: string
  romaji: string
  category: VocabCategory
  meaning_zh: string
  clue_zh: string
  example_ja: string
  example_zh: string
  min_kana_group_id: string
}

export interface ModifierFold {
  /** ja 的连续子串，以 head 结尾。 */
  phrase: string
  head: string
}

export interface ReadingPassage {
  id: string
  level: ReadingLevel
  genre: ReadingGenre
  title_zh: string
  /** 全角斜线「／」表示换行（对话换人、游戏文本换行）。 */
  ja: string
  /** 口语缩约还原后的标准日文；没有缩约的 Level 1、2 为空串。 */
  restored_ja: string
  modifier_fold_target: ModifierFold[]
  zh: string
  check_question_zh: string
  check_answer_zh: string
  /** ja 的连续子串，且在 ja 中只出现一次。 */
  check_evidence_span: string
  min_kana_group_id: string
  /** 'original' 为本站原创，否则为 ContentSource.id。 */
  source_tag: string
}

export interface ContentSource {
  id: string
  name: string
  genre: ReadingGenre
  commercial_ok: boolean
  license_condition: string
  recommended_level: ReadingLevel
  url: string
}

export interface KanaContent {
  groups: KanaGroup[]
  kana: KanaItem[]
  words: KanaWord[]
  confusables: KanaConfusable[]
  rules: KanaRule[]
}

export interface SkeletonContent {
  points: SkeletonPoint[]
  sentences: SkeletonSentence[]
}

export interface VocabContent {
  items: VocabItem[]
}

export interface ReadingContent {
  passages: ReadingPassage[]
  sources: ContentSource[]
}

export interface ContentMeta {
  /** 全部内容的 SHA-256 前 16 位；内容不变则不变。 */
  content_hash: string
  counts: Record<${union(names)}, number>
  kana_by_category: Record<KanaCategory, number>
  kana_by_tier: Record<KanaTier, number>
  kana_words_by_group: Record<string, number>
  kana_words_by_type: Record<KanaWordType, number>
  skeleton_by_category: Record<SkeletonCategory, number>
  skeleton_trap_sentences: number
  vocab_by_batch: Record<string, number>
  vocab_by_category: Record<VocabCategory, number>
  vocab_with_example: number
  reading_by_level: Record<string, number>
  reading_by_genre: Record<ReadingGenre, number>
  reading_with_modifier_fold: number
}
`

const json = (value) => `${JSON.stringify(value, null, 2)}\n`
const outputs = {
  'kana.json': json({
    groups: tables.kana_groups,
    kana: tables.kana,
    words: tables.kana_words,
    confusables: tables.kana_confusables,
    rules: tables.kana_rules,
  }),
  'skeleton.json': json({ points: tables.skeleton, sentences: tables.skeleton_sentences }),
  'vocab.json': json({ items: tables.vocab }),
  'reading.json': json({ passages, sources: tables.sources }),
}
const hash = createHash('sha256')
for (const text of Object.values(outputs)) hash.update(text)

const counts = Object.fromEntries(names.map((name) => [name, tables[name].length]))
outputs['meta.json'] = json({
  content_hash: hash.digest('hex').slice(0, 16),
  counts,
  kana_by_category: countBy(tables.kana, 'category'),
  kana_by_tier: countBy(tables.kana, 'tier'),
  kana_words_by_group: countBy(tables.kana_words, 'group_id'),
  kana_words_by_type: countBy(tables.kana_words, 'word_type'),
  skeleton_by_category: countBy(tables.skeleton, 'category'),
  skeleton_trap_sentences: trapCount,
  vocab_by_batch: countBy(tables.vocab, 'batch_no'),
  vocab_by_category: vocabByCategory,
  vocab_with_example: tables.vocab.filter((item) => item.example_ja !== '').length,
  reading_by_level: countBy(passages, 'level'),
  reading_by_genre: countBy(passages, 'genre'),
  reading_with_modifier_fold: foldCount,
})
outputs['types.ts'] = typesSource

if (!checkOnly) {
  await mkdir(outDir, { recursive: true })
  await Promise.all(Object.entries(outputs).map(([file, text]) => writeFile(join(outDir, file), text)))
}

console.log(`✓ 内容校验通过${checkOnly ? '（--check，未写文件）' : '，已生成 src/generated/content/'}`)
for (const name of names) console.log(`  ${name.padEnd(20)}${String(counts[name]).padStart(5)} 条`)
