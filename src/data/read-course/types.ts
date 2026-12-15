/** 「日语只读课」数据模型。页面与构建期校验脚本共用同一份类型。 */

/** 条目类型：假名 / 语法（含助词）/ 纯假名词 / 假朋友 / 不透明汉字词 / 口语缩约。 */
export type ItemKind = 'kana' | 'grammar' | 'kanaWord' | 'falseFriend' | 'opaque' | 'contraction'

export type SyllabusItem = {
  id: string
  kind: ItemKind
  /** 展示写法，例如 の、です、大家。 */
  label: string
  /** 行间解释用的短释义。 */
  gloss: string
  /** 负荷分值：新假名 0.5（已会原字的浊音、小字 0.25）+ 新含义 0–1.5。 */
  pts: number
  /** 本条目新解锁的假名字符。 */
  kana: string[]
  /** 前置依赖条目 ID。 */
  deps: string[]
  /** 正文里默认指向本条目的写法（纯假名或汉字词）。 */
  forms: string[]
  /** 在日常日推里的相对出现频次，用来估算覆盖率。 */
  freq: number
  /** 所在课次。 */
  lesson: number
  /** 默读标签覆盖（例如 は 作助词读 wa）。 */
  romaji?: string
  /** 朗读文本覆盖。 */
  say?: string
}

export type SeasonInfo = {
  n: 1 | 2 | 3
  name: string
  from: number
  to: number
  focus: string
  /** 季末可读能力。 */
  canRead: string
}

export type SyllabusLesson = {
  n: number
  season: 1 | 2 | 3
  /** 全程第几周（1–9）。 */
  week: number
  title: string
  /** 一句话主题预告。 */
  theme: string
  items: SyllabusItem[]
  /** 是否已有完整可学内容。 */
  playable: boolean
}

/** 正文里的一个可点小块。 */
export type Token = {
  /** 原文。 */
  s: string
  /** 行间大白话；标点、数字没有。 */
  gloss?: string
  /** 关联条目。 */
  items: string[]
  /** 纯假名块的罗马字。 */
  romaji?: string
  /** 标点、数字等不可点内容。 */
  plain: boolean
}

/** 二选一小判断。meaning：看日文选中文；pick：看中文选日文（常用于「同汉字、只差假名」）。 */
export type Check = {
  kind: 'meaning' | 'pick'
  /** meaning 类展示的日文句（分词写法）。 */
  ja?: string
  /** 问题（人话）。 */
  q: string
  /** meaning：两个中文选项；pick：两个日文选项（分词写法）。 */
  options: [string, string]
  answer: 0 | 1
  /** 一行点破：答错时原地给出。 */
  why: string
  /** 这道题考的条目，用于个人补漏。 */
  items: string[]
  /** pick 类：两个选项同汉字、只差假名词尾或助词。 */
  contrast?: boolean
  /** 决定答案的那几个假名。 */
  hinge?: string
}

export type Line = {
  ja: string
  zh: string
}

export type ReviewLine = Line & {
  who?: string
  /** 可以被个人补漏句替换的句子（不承担固定重现任务）。 */
  flex?: boolean
  check?: Check
}

export type Confuse = {
  /** 容易混的另一个写法。 */
  other: string
  /** 一行区分办法。 */
  tip: string
}

export type Card = {
  item: string
  /** 先让你猜的句子：除本项外全认识。 */
  guess: Line
  /** ≤20 字大白话。 */
  plain: string
  /** 记忆钩 / 补充一句（可省）。 */
  hook?: string
  confuse?: Confuse
  checks: Check[]
}

export type StoryLine = Line & {
  /** 说话人或落款（界面标签）。 */
  who?: string
  /** plate 门牌 · note 便条 · say 对白 · post 日推 · sign 画面里的字。 */
  as: 'plate' | 'note' | 'say' | 'post' | 'sign'
  /** 新的一格 / 一幕：中文场景说明。 */
  scene?: string
  /** 主角自己（聊天靠右）。 */
  me?: boolean
}

export type RealCard = {
  /** 在哪儿能看到。 */
  where: string
  lines: Line[]
  /** 一句读法提示。 */
  note: string
}

export type LessonContent = {
  n: number
  /** 体裁说明，例如「门牌与留言条」。 */
  genre: string
  review?: {
    lead: string
    lines: ReviewLine[]
  }
  cards: Card[]
  story: {
    title: string
    /** 开场一句话交代。 */
    setup: string
    lines: StoryLine[]
    checks: [Check, Check]
  }
  /** 真实告示 / 商品说明小卡片（第 6 课起）。 */
  real?: RealCard
  wrap: {
    /** 下集预告：一句现在已经能看懂的日文。 */
    teaser: Line
    teaserLead: string
  }
}
