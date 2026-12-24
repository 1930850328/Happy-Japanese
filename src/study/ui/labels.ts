import type { ReadingGenre, ReadingLevel, VocabCategory } from '../../generated/content/types.ts'
import { contentRepo, romajiLabel, type ExerciseKind, type MasteryLevel } from '../engine/index.ts'

export const LEVEL_LABEL: Record<MasteryLevel, string> = { unseen: '没学过', seen_today: '今天认过', next_day: '隔天还认得', solid: '稳了' }

export const GENRE_LABEL: Record<ReadingGenre, string> = {
  tweet: '日推', chat: '群聊', manga: '漫画对白', game: '游戏文本', sign: '告示', short_essay: '短文',
}
export const GENRES = Object.keys(GENRE_LABEL) as ReadingGenre[]

export const READING_LEVELS: { level: ReadingLevel; titleZh: string; noteZh: string }[] = [
  { level: 1, titleZh: '一两句短话', noteZh: '告示、短推，看清「是不是、能不能」' },
  { level: 2, titleZh: '日常对话', noteZh: '群聊和小故事，开始有长一点的修饰' },
  { level: 3, titleZh: '真实口语', noteZh: '缩略说法很多，读不动可以展开完整说法' },
  { level: 4, titleZh: '长句与伏笔', noteZh: '一句话里套着一句话，读懂言外之意' },
]

export const CATEGORY_LABEL: Record<VocabCategory, { titleZh: string; noteZh: string; sample: string }> = {
  hiragana_word: { titleZh: '平假名词', noteZh: '没有汉字可以靠', sample: 'それ' },
  katakana_word: { titleZh: '片假名外来语', noteZh: '念出来就像英语', sample: 'テレビ' },
  kanji_false_friend: { titleZh: '中日假朋友', noteZh: '汉字认识，意思不同', sample: '新聞' },
  kana_written_kanji: { titleZh: '常写假名的汉字词', noteZh: '换成汉字就懂了', sample: 'わかる' },
}
export const CATEGORIES = Object.keys(CATEGORY_LABEL) as VocabCategory[]

/** 假名组可以单独练的题型。 */
export const KANA_DRILLS: { kind: ExerciseKind; labelZh: string }[] = [
  { kind: 'kana_choice', labelZh: '看假名选读音' },
  { kind: 'kana_font_hunt', labelZh: '招牌找字' },
  { kind: 'kana_confusable_duel', labelZh: '易混快打' },
  { kind: 'kana_word_fill', labelZh: '单词补全' },
  { kind: 'kana_romaji_input', labelZh: '看假名填罗马音' },
  { kind: 'kana_word_sprint', labelZh: '连词速答' },
]

export const presetShortName = (nameZh: string) => nameZh.replace(/（[^）]*）/, '')

/** 学习项 id → 结算页上给人看的名字。 */
export function describeItem(id: string): { ja: string; noteZh: string } {
  const kana = contentRepo.kanaById.get(id)
  if (kana) return { ja: kana.char, noteZh: romajiLabel(kana) }
  const point = contentRepo.pointById.get(id)
  if (point) return { ja: point.pattern, noteZh: '句子骨架' }
  const word = contentRepo.vocabById.get(id)
  if (word) return { ja: word.surface, noteZh: word.meaning_zh }
  const passage = contentRepo.passageById.get(id)
  return { ja: '', noteZh: passage?.title_zh ?? id }
}

export const formatSeconds = (ms: number) => `${(ms / 1000).toFixed(1)} 秒`
