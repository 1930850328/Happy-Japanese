import type { Card, Check, Confuse, ReviewLine, StoryLine } from '../types'

/** 看日文、选中文。 */
export function mean(ja: string, q: string, options: [string, string], answer: 0 | 1, why: string, items: string[], hinge?: string): Check {
  return { kind: 'meaning', ja, q, options, answer, why, items, hinge }
}

/** 看中文、选日文。 */
export function pick(q: string, options: [string, string], answer: 0 | 1, why: string, items: string[], hinge?: string): Check {
  return { kind: 'pick', q, options, answer, why, items, hinge }
}

/** 看中文、选日文：两个选项同汉字、只差假名。 */
export function duel(q: string, options: [string, string], answer: 0 | 1, why: string, items: string[], hinge?: string): Check {
  return { kind: 'pick', q, options, answer, why, items, hinge, contrast: true }
}

export function card(item: string, ja: string, zh: string, plain: string, checks: Check[], extra: { hook?: string; confuse?: Confuse } = {}): Card {
  return { item, guess: { ja, zh }, plain, checks, ...extra }
}

type LineOpts = { scene?: string }

export const say = (who: string, ja: string, zh: string, opts: LineOpts = {}): StoryLine => ({ as: 'say', who, ja, zh, ...opts })
export const me = (ja: string, zh: string, opts: LineOpts = {}): StoryLine => ({ as: 'say', who: '李', me: true, ja, zh, ...opts })
export const post = (who: string, ja: string, zh: string, opts: LineOpts = {}): StoryLine => ({ as: 'post', who, me: who === '李', ja, zh, ...opts })
export const plate = (ja: string, zh: string, opts: LineOpts = {}): StoryLine => ({ as: 'plate', ja, zh, ...opts })
export const note = (ja: string, zh: string, opts: LineOpts = {}): StoryLine => ({ as: 'note', ja, zh, ...opts })

/** 温故句：固定句。 */
export const rv = (ja: string, zh: string, check?: Check): ReviewLine => ({ ja, zh, check })
/** 温故句：可被个人补漏句替换。 */
export const rf = (ja: string, zh: string): ReviewLine => ({ ja, zh, flex: true })
