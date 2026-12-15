/**
 * 野生生肉解析校验：不开浏览器，直接跑本地引擎。
 * 这些句子都不在 corpus.ts 里，专门盯三件事：
 *   1. 绝不劈开「双字汉字名词 + する变形」；
 *   2. 拆片没有空词干、没有空解释；
 *   3. 「← 倒着读」里一定带着动词本身的意思。
 */
import { expect, test } from '@playwright/test'

import { analyze, lexiconProblems } from '../src/pages/raw-lens/analyzer'
import { CORPUS } from '../src/pages/raw-lens/corpus'
import { BASE_KATAKANA, baseKatakanaOf } from '../src/pages/raw-lens/kana'
import { DECODE_GROUPS, DECODE_WORDS } from '../src/pages/raw-lens/kataDecode'
import { composeTail, stemLabel } from '../src/pages/raw-lens/lens-utils'
import type { LensToken } from '../src/pages/raw-lens/types'

type Wild = {
  text: string
  /** 必须各自是一个完整词块的片段（token 的原文必须等于它）。 */
  whole: string[]
  /** [词块原文, 倒着读里必须出现的词] */
  reads?: [string, string][]
  /** [词块原文, 标准形还原层] */
  restores?: [string, string][]
}

const WILD: Wild[] = [
  {
    text: '昨日のツイート、変な意味で誤解されちゃったみたいで申し訳ない。',
    whole: ['誤解されちゃった'],
    reads: [['誤解されちゃった', '誤解']],
    restores: [['誤解されちゃった', '誤解されてしまった']],
  },
  {
    text: '気づいたらもう三時間も経ってた。',
    whole: ['気づいたら', '経ってた'],
    reads: [['経ってた', '经过'], ['気づいたら', '察觉']],
    restores: [['経ってた', '経っていた']],
  },
  {
    text: '新作ゲームをプレイしてみたけど、思ったより難しい。',
    whole: ['プレイしてみた', '思った'],
    reads: [['プレイしてみた', '玩']],
  },
  { text: '今週中にこのステージをクリアしておきたい。', whole: ['クリアしておきたい'], reads: [['クリアしておきたい', '通关']] },
  { text: '上司に確認したら、来週まで待ってくださいと言われた。', whole: ['確認したら', '待ってください', '言われた'] },
  {
    text: '連絡できなくてごめん、スマホが壊れてた。',
    whole: ['連絡できなくて', '壊れてた'],
    restores: [['壊れてた', '壊れていた']],
  },
  { text: '予定を調整してもらえると助かります。', whole: ['調整してもらえる', '助かります'] },
  { text: 'このクエスト、レベルを上げないと絶対に勝てない。', whole: ['上げない', '勝てない'], reads: [['勝てない', '赢']] },
  { text: '彼は何も言わずに部屋を出ていった。', whole: ['言わずに', '出ていった'] },
  { text: 'あの日の約束を、私はまだ忘れられずにいる。', whole: ['約束', '忘れられずに'] },
  { text: '雨が降り続けているせいで、試合は中止になった。', whole: ['降り続けている', 'なった'] },
  {
    text: '勉強しなきゃいけないのに、ついスマホを見ちゃう。',
    whole: ['勉強しなきゃいけない', '見ちゃう'],
    reads: [['勉強しなきゃいけない', '学习']],
    restores: [['見ちゃう', '見てしまう']],
  },
  { text: 'データが消えてしまう前に、必ずセーブしておいてください。', whole: ['消えてしまう', 'セーブしておいてください'] },
  { text: '信じてもらえないかもしれないけど、本当に見たんだ。', whole: ['信じてもらえない', '見た'] },
  { text: '推しのライブに当選して、嬉しすぎて泣いてる。', whole: ['推し', '当選して', '泣いてる'], restores: [['泣いてる', '泣いている']] },
  { text: '部長に報告させられた上に、残業まで頼まれた。', whole: ['報告させられた', '頼まれた'] },
]

const tokensOf = (text: string): LensToken[] => analyze(text).sentences.flatMap((sentence) => sentence.tokens)

test('wild text: noun + する compounds are never split and every expected block is one token', () => {
  for (const sample of WILD) {
    const texts = tokensOf(sample.text).map((token) => token.text)
    expect(texts.join(''), sample.text).toBe(sample.text.replace(/\s/g, ''))
    for (const block of sample.whole) expect(texts, `${sample.text} → ${texts.join(' | ')}`).toContain(block)
  }
})

test('wild text: no brick is empty and 倒着读 always keeps the verb', () => {
  for (const sample of WILD) {
    const tokens = tokensOf(sample.text)
    for (const token of tokens.filter((candidate) => candidate.kind === 'tail')) {
      const where = `${sample.text} → ${token.text}`
      expect(token.stem?.text, where).toBeTruthy()
      expect(stemLabel(token), where).not.toBe('')
      expect(stemLabel(token), where).not.toBe('·')
      for (const piece of token.pieces ?? []) expect(piece.gloss, `${where} / ${piece.text}`).not.toBe('')
      // 倒着读的最后一段永远是动词本身（大白话或汉字兜底），不会只剩一个「了」。
      const reading = composeTail(token).split(' · ')
      expect(reading.length, where).toBeGreaterThan(0)
      expect(reading[reading.length - 1], where).toBe(stemLabel(token).split(/[；（，]/)[0].split('…').find(Boolean))
    }
    for (const [block, word] of sample.reads ?? []) {
      const token = tokens.find((candidate) => candidate.text === block)
      expect(token && composeTail(token), `${sample.text} → ${block}`).toContain(word)
    }
    for (const [block, standard] of sample.restores ?? []) {
      const token = tokens.find((candidate) => candidate.text === block)
      expect(token?.restore?.join(''), `${sample.text} → ${block}`).toBe(standard)
    }
  }
})

test('wild text: two-kanji nouns before する stay whole across a broad sweep', () => {
  const nouns = ['誤解', '確認', '連絡', '調整', '勉強', '報告', '説明', '準備', '心配', '約束', '我慢', '料理', '注文', '案内', '遅刻']
  const tails = ['する', 'した', 'して', 'しない', 'します', 'された', 'させられた', 'できない', 'しちゃった', 'しておく', 'してみた']
  for (const noun of nouns) {
    for (const tail of tails) {
      const text = `明日は${noun}${tail}。`
      const texts = tokensOf(text).map((token) => token.text)
      expect(texts, `${text} → ${texts.join(' | ')}`).toContain(`${noun}${tail}`)
    }
  }
})

test('lexicon and corpus: every gloss is at most 15 characters, corpus is 4 × 15', () => {
  expect(lexiconProblems()).toEqual([])
  expect(CORPUS).toHaveLength(60)
  for (const channel of ['tweet', 'anime', 'game', 'novel']) {
    expect(CORPUS.filter((item) => item.channel === channel)).toHaveLength(15)
  }
  for (const item of CORPUS) {
    for (const token of item.sentence.tokens) {
      const glosses = [token.gloss, token.whole, token.stem?.gloss, ...(token.pieces ?? []).map((piece) => piece.gloss)]
      for (const gloss of glosses) expect([...(gloss ?? '')].length, `${item.id} ${token.text}: ${gloss}`).toBeLessThanOrEqual(15)
      if (token.kind === 'tail') {
        expect(stemLabel(token), `${item.id} ${token.text}`).not.toBe('')
        for (const piece of token.pieces ?? []) expect(piece.gloss, `${item.id} ${token.text} / ${piece.text}`).not.toBe('')
      }
      if (token.kind === 'glue' || token.kind === 'kana') expect(token.gloss, `${item.id} ${token.text}`).toBeTruthy()
    }
  }
})

test('katakana decoder: 30 words in 5 groups cover all 46 base katakana', () => {
  expect(DECODE_GROUPS).toHaveLength(5)
  for (const group of DECODE_GROUPS) expect(group.words).toHaveLength(6)
  expect(new Set(DECODE_WORDS.map((entry) => entry.word)).size).toBe(30)
  const seen = new Set(DECODE_WORDS.flatMap((entry) => baseKatakanaOf(entry.word)))
  expect(BASE_KATAKANA).toHaveLength(46)
  expect(BASE_KATAKANA.filter((kana) => !seen.has(kana))).toEqual([])
})
