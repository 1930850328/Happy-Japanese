// 由 scripts/build-content.mjs 自动生成，请勿手改。字段名与 content/*.csv 表头一致。

export type KanaScript = 'hiragana' | 'katakana'
export type KanaCategory = 'base' | 'dakuon' | 'handakuon' | 'sokuon' | 'chouon' | 'youon' | 'gairaion'
/** core：主线必修；rare：极低频，只放图鉴。 */
export type KanaTier = 'core' | 'rare'
/** cursive：整字草书；component：取汉字的一部分；derived：由基础假名变来；symbol：符号。 */
export type KanaOriginType = 'cursive' | 'component' | 'derived' | 'symbol'
export type MnemonicStrength = 'strong' | 'medium' | 'weak'
/** pure_kana：平假名词；loanword：外来语；kanji_kana：汉字夹假名；kana_native：习惯写成片假名的日语固有词。 */
export type KanaWordType = 'pure_kana' | 'loanword' | 'kanji_kana' | 'kana_native'
/** top：见于高频词表；common：常用但不在其中。 */
export type UsageTier = 'top' | 'common'
export type ConfusableScript = 'hiragana' | 'katakana' | 'kanji_lookalike'
export type SkeletonCategory = 'particle' | 'ending' | 'contraction' | 'modifier'
export type VocabCategory = 'hiragana_word' | 'katakana_word' | 'kanji_false_friend' | 'kana_written_kanji'
export type ReadingGenre = 'tweet' | 'chat' | 'manga' | 'game' | 'sign' | 'short_essay'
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
  counts: Record<'kana_groups' | 'kana' | 'kana_words' | 'kana_confusables' | 'kana_rules' | 'skeleton' | 'skeleton_sentences' | 'vocab' | 'reading' | 'sources', number>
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
