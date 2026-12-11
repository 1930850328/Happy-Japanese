/*
 * Landing content.
 *
 * This page shows an IMAGINED final version of Happy Japanese. Numbers and
 * features marked "concept" below (song library size, levels beyond the 21-day
 * course, apps, sync) are aspirational copy, not current product facts.
 */

export type Part = string | [base: string, reading: string]

/* ---- Hero: word of the day ---------------------------------------- */

export const WORDS: { ja: string; kana: string; zh: string }[] = [
  { ja: '木漏れ日', kana: 'こもれび', zh: '从树叶缝隙间漏下来的阳光' },
  { ja: '積ん読', kana: 'つんどく', zh: '买了书，堆着不读' },
  { ja: '一期一会', kana: 'いちごいちえ', zh: '一生只有一次的相遇' },
  { ja: '森林浴', kana: 'しんりんよく', zh: '去森林里待着，让身心放松' },
  { ja: 'お疲れ様', kana: 'おつかれさま', zh: '“辛苦啦”——下班时互相说的话' },
  { ja: 'ただいま', kana: 'ただいま', zh: '“我回来了”——进门时说的那一句' },
]

/* ---- Demo 1: reading a note ---------------------------------------- */

export interface NoteToken {
  parts: Part[]
  zh?: string
}

export const NOTE: { tokens: NoteToken[]; zh: string }[] = [
  { tokens: [{ parts: [['田中', 'たなか']], zh: '田中（姓）' }, { parts: ['さんへ'], zh: '致……先生/女士' }], zh: '致田中：' },
  {
    tokens: [
      { parts: [['今日', 'きょう'], 'は'], zh: '今天' },
      { parts: [['先', 'さき'], 'に'], zh: '先' },
      { parts: [['帰', 'かえ'], 'ります。'], zh: '回去（帰る）' },
    ],
    zh: '今天我先回去了。',
  },
  {
    tokens: [
      { parts: [['冷蔵庫', 'れいぞうこ'], 'に'], zh: '在冰箱里' },
      { parts: ['ケーキが'], zh: '蛋糕' },
      { parts: ['あります。'], zh: '有（ある）' },
    ],
    zh: '冰箱里有蛋糕。',
  },
  {
    tokens: [
      { parts: [['食', 'た'], 'べても'], zh: '吃（食べる）+ ても' },
      { parts: ['いいですよ。'], zh: '〜てもいい：可以……' },
    ],
    zh: '可以吃哦。',
  },
  {
    tokens: [
      { parts: [['明日', 'あした'], 'の'], zh: '明天的' },
      { parts: [['会議', 'かいぎ'], 'は'], zh: '会议' },
      { parts: [['十時', 'じゅうじ'], 'からです。'], zh: '从十点开始' },
    ],
    zh: '明天的会议从十点开始。',
  },
  {
    tokens: [
      { parts: [['遅', 'おく'], 'れないで'], zh: '不要迟到（遅れる）' },
      { parts: ['ください。'], zh: '〜ないでください：请不要……' },
    ],
    zh: '请不要迟到。',
  },
  { tokens: [{ parts: [['佐藤', 'さとう']], zh: '佐藤（姓）' }], zh: '佐藤' },
]

export const NOTE_QUIZ = [
  {
    q: '冰箱里的蛋糕，田中可以吃吗？',
    options: ['可以', '不可以', '没有说'],
    answer: 0,
    evidence: 3,
    why: '〜てもいい 表示许可：吃也可以。',
  },
  {
    q: '明天的会议几点开始？',
    options: ['九点', '十点', '十一点'],
    answer: 1,
    evidence: 4,
    why: '十時から：从十点开始。',
  },
]

/* ---- Demo 2: training wheels off ----------------------------------- */

export interface AssistToken {
  parts: Part[]
  ro: string
}

export const ASSIST: { tokens: AssistToken[]; zh: string }[] = [
  {
    tokens: [
      { parts: [['部屋', 'へや']], ro: 'heya' },
      { parts: ['の'], ro: 'no' },
      { parts: [['中', 'なか']], ro: 'naka' },
      { parts: ['で'], ro: 'de' },
      { parts: ['ご', ['飯', 'はん']], ro: 'gohan' },
      { parts: ['を'], ro: 'o' },
      { parts: [['食', 'た'], 'べては'], ro: 'tabete wa' },
      { parts: ['いけません。'], ro: 'ikemasen' },
    ],
    zh: '房间里不能吃东西。',
  },
  {
    tokens: [
      { parts: ['まだ'], ro: 'mada' },
      { parts: [['知', 'し'], 'らない'], ro: 'shiranai' },
      { parts: [['道', 'みち']], ro: 'michi' },
      { parts: ['でも'], ro: 'demo' },
      { parts: ['いい。'], ro: 'ii' },
    ],
    zh: '即使是不熟悉的路，也没关系。',
  },
  {
    tokens: [
      { parts: [['入口', 'いりぐち']], ro: 'iriguchi' },
      { parts: ['で'], ro: 'de' },
      { parts: [['名前', 'なまえ']], ro: 'namae' },
      { parts: ['を'], ro: 'o' },
      { parts: [['書', 'か'], 'いて'], ro: 'kaite' },
      { parts: ['ください。'], ro: 'kudasai' },
    ],
    zh: '请在入口处写下名字。',
  },
]

/** Where each crutch is dropped along the course. */
export const ASSIST_STOPS = [
  { day: 1, note: '三根拐杖都在' },
  { day: 4, note: '罗马音退场' },
  { day: 10, note: '中文退场' },
  { day: 21, note: '裸读' },
]

/* ---- Demo 3: song --------------------------------------------------- */

export interface Gloss {
  reading: string
  kind: string
  zh: string
  note: string
  lesson: string
}

export const GLOSS: Record<string, Gloss> = {
  朝: { reading: 'あさ', kind: '名词', zh: '早晨', note: '朝のひかりが：が 标出主语——“清晨的光”。', lesson: '入门 · 第 6 天' },
  言う: { reading: 'いう', kind: '动词', zh: '说', note: '〜と言う：と 引出说话的内容。', lesson: '入门 · 第 15 天' },
  でもいい: {
    reading: 'でもいい',
    kind: '表达',
    zh: '即使……也可以',
    note: '给自己松绑的说法：ゆっくりでもいい，慢一点也没关系。',
    lesson: '入门 · 第 12 天',
  },
  歩けば: {
    reading: 'あるけば',
    kind: '动词 · ば形',
    zh: '只要走……',
    note: 'ば形表示“如果……就……”。歩く → 歩けば。',
    lesson: 'N4 · 第 11 课',
  },
  行こう: { reading: 'いこう', kind: '动词 · 意向形', zh: '走吧', note: '意向形用来邀请或下决心：一緒に行こう。', lesson: 'N5 · 第 18 课' },
  なろう: {
    reading: 'なろう',
    kind: '动词 · 意向形',
    zh: '变得……吧',
    note: '好きになる 是“喜欢上”；なろう：试着喜欢上吧。',
    lesson: 'N5 · 第 18 课',
  },
}

/** Notes are pentatonic scale degrees for the little music-box tune. */
export const LYRICS = [
  { start: 0, end: 5200, ja: '朝のひかりが 窓をたたく', zh: '清晨的光轻轻敲着窗', terms: ['朝'], notes: [2, 3, 4, 3, 2, 1, 2, 3] },
  { start: 5200, end: 10400, ja: '小さな声で おはようと言う', zh: '我用小小的声音说早安', terms: ['言う'], notes: [4, 3, 2, 3, 4, 5, 4, 3] },
  { start: 10400, end: 15800, ja: 'まだ知らない 道でもいい', zh: '即使是不熟悉的路也没关系', terms: ['でもいい'], notes: [5, 4, 3, 4, 5, 6, 5, 4] },
  { start: 15800, end: 21400, ja: '君と歩けば こわくない', zh: '只要和你一起走，我就不害怕', terms: ['歩けば'], notes: [3, 4, 5, 4, 3, 2, 3, 2] },
  { start: 21400, end: 27000, ja: 'ゆっくりでも 前へ行こう', zh: '就算慢一点，也向前走吧', terms: ['行こう'], notes: [2, 3, 4, 5, 6, 5, 4, 5] },
  { start: 27000, end: 33000, ja: '今日のぼくを 好きになろう', zh: '试着喜欢今天的自己吧', terms: ['なろう'], notes: [6, 5, 4, 3, 2, 3, 1, 0] },
]
export const SONG_MS = 33000
/** C major pentatonic, C4 … E5. */
export const SCALE = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25]

/* ---- Demo 4: spaced review ------------------------------------------ */

export const REVIEW = [
  { ja: '学校', kana: 'がっこう', zh: '学校', ex: '学校へ行きます。', exZh: '去学校。' },
  { ja: '時間', kana: 'じかん', zh: '时间', ex: '時間がありません。', exZh: '没有时间。' },
  { ja: '電車', kana: 'でんしゃ', zh: '电车', ex: '電車で帰ります。', exZh: '坐电车回去。' },
  { ja: '勉強', kana: 'べんきょう', zh: '学习', ex: '日本語を勉強します。', exZh: '学习日语。' },
  { ja: '先生', kana: 'せんせい', zh: '老师', ex: '先生に聞きます。', exZh: '问老师。' },
]

export const BUCKETS = ['今天', '明天', '3 天后', '7 天后'] as const
export const GRADES = [
  { label: '忘了', to: 1 },
  { label: '有点模糊', to: 2 },
  { label: '记得', to: 3 },
] as const

/* ---- Method ---------------------------------------------------------- */

export const LOOP = [
  { key: 'rule', title: '理解', text: '每条规则先用中文讲明白“为什么这样说”，配上能一眼看懂的例句。' },
  { key: 'spot', title: '辨认', text: '在留言条、通知和歌词里，把刚学的词和语法自己认出来。' },
  { key: 'recall', title: '脱拐杖回忆', text: '罗马音、假名、中文一层层撤掉，遮住答案，先自己想。' },
  { key: 'space', title: '延迟复习', text: '快忘的时候它会回来找你：1 天、3 天、7 天后还答得对，才算会。' },
] as const

/* ---- Dark showcase: sentence anatomy -------------------------------- */

export interface Piece {
  t: string
  rb?: string
  rt?: string
  role?: string
  zh?: string
  from?: string
  lesson?: string
  ex?: [ja: string, zh: string]
}

export const ANATOMY: Piece[] = [
  { t: '君', rt: 'きみ', role: '名词', zh: '你', lesson: 'N5 · 第 2 课', ex: ['君の名前は？', '你的名字是？'] },
  { t: 'と', role: '助词', zh: '和……一起', lesson: '入门 · 第 5 天', ex: ['友だちと行く。', '和朋友一起去。'] },
  { t: '歩けば', rb: '歩', rt: 'ある', role: '动词 · ば形', zh: '只要走……', from: '歩く → 歩けば', lesson: 'N4 · 第 11 课', ex: ['毎日歩けば、元気になる。', '每天走一走，人就有精神。'] },
  { t: '、' },
  { t: 'こわくない', role: 'い形容词 · 否定', zh: '不害怕', from: 'こわい → こわくない', lesson: 'N5 · 第 8 课', ex: ['この映画はこわくない。', '这部电影不可怕。'] },
  { t: '。' },
]

/* ---- Route (concept) -------------------------------------------------- */

export const ROUTE = [
  { level: '入门', span: '21 天', words: '五十音 + 271 词', goal: '读懂留言条和通知' },
  { level: 'N5', span: '约 2 个月', words: '800 词', goal: '读懂日常短文' },
  { level: 'N4', span: '约 3 个月', words: '1,500 词', goal: '读懂邮件和说明' },
  { level: 'N3', span: '约 5 个月', words: '3,700 词', goal: '读懂博客和漫画' },
  { level: 'N2', span: '约 7 个月', words: '6,000 词', goal: '读懂新闻和轻小说' },
  { level: 'N1', span: '约 10 个月', words: '10,000 词', goal: '读懂评论和文学' },
]

export const STATS = [
  { n: '1,200', unit: '首', label: '可逐词点开的日歌' },
  { n: '380', unit: '段', label: '带双语字幕的动画片段' },
  { n: '2,136', unit: '字', label: '常用汉字全覆盖' },
  { n: '1·3·7', unit: '天', label: '自动安排的复习间隔' },
]

/* ---- FAQ ---------------------------------------------------------------- */

export const FAQ = [
  {
    q: '完全零基础，可以直接开始吗？',
    a: '可以。第 1 天从认出「あ」开始，前三天把平假名、片假名、浊音和长音建立起来，之后才进入句子。',
  },
  {
    q: '每天要花多长时间？',
    a: '一课不超过 60 分钟，讲解、练习、复习和休息都算在里面，不另加课外任务。忙的时候只做复习也可以，十分钟左右。',
  },
  {
    q: '和背单词 App 有什么不一样？',
    a: '这里没有孤立的单词表。每个词都先出现在一句读得懂的话里，再被撤掉辅助让你回忆，最后在歌词和字幕里重新遇到。进度只来自你答对的题，而不是你划过的卡片。',
  },
  {
    q: '歌曲和动画是另外一条学习线吗？',
    a: '不是。它们只用你学过的词和语法：没学过的部分会被折叠起来，学到了才展开。听歌和追番是复习主课程的方式，而不是另一门课。',
  },
  {
    q: '需要下载或注册吗？',
    a: '不需要。打开浏览器就能开始，进度先保存在本机；登录后会在手机和电脑之间同步。',
  },
]
