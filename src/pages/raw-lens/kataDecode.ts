/**
 * 片假名 30 词无声破译：全是中文母语者早就知道答案的词。
 * 5 组 × 6 词，合起来把 46 个基础片假名全部过一遍（tests/raw-lens-wild.spec.ts 有断言）。
 */

export type DecodeWord = {
  word: string
  /** 读出来像哪个词。 */
  source: string
  /** 中文答案。 */
  zh: string
}

export type DecodeGroup = { title: string; words: DecodeWord[] }

export const DECODE_GROUPS: DecodeGroup[] = [
  {
    title: '游戏',
    words: [
      { word: 'ゲーム', source: 'game', zh: '游戏' },
      { word: 'ポケモン', source: 'Pokémon', zh: '宝可梦' },
      { word: 'マリオ', source: 'Mario', zh: '马力欧' },
      { word: 'スイッチ', source: 'Switch', zh: 'Switch 游戏机' },
      { word: 'レベル', source: 'level', zh: '等级' },
      { word: 'セーブ', source: 'save', zh: '存档' },
    ],
  },
  {
    title: '动漫与品牌',
    words: [
      { word: 'アニメ', source: 'anime', zh: '动画' },
      { word: 'ナルト', source: 'NARUTO', zh: '火影忍者' },
      { word: 'ワンピース', source: 'ONE PIECE', zh: '海贼王' },
      { word: 'ウルトラマン', source: 'Ultraman', zh: '奥特曼' },
      { word: 'ユニクロ', source: 'UNIQLO', zh: '优衣库' },
      { word: 'トヨタ', source: 'TOYOTA', zh: '丰田' },
    ],
  },
  {
    title: '日常',
    words: [
      { word: 'コンビニ', source: 'convenience', zh: '便利店' },
      { word: 'コーヒー', source: 'coffee', zh: '咖啡' },
      { word: 'ラーメン', source: 'ramen', zh: '拉面' },
      { word: 'タクシー', source: 'taxi', zh: '出租车' },
      { word: 'ホテル', source: 'hotel', zh: '酒店' },
      { word: 'ミルク', source: 'milk', zh: '牛奶' },
    ],
  },
  {
    title: '数码',
    words: [
      { word: 'スマホ', source: 'smartphone', zh: '智能手机' },
      { word: 'カメラ', source: 'camera', zh: '相机' },
      { word: 'ネット', source: 'net', zh: '网络' },
      { word: 'ツイッター', source: 'Twitter', zh: '推特' },
      { word: 'パソコン', source: 'personal computer', zh: '电脑' },
      { word: 'エアコン', source: 'air conditioner', zh: '空调' },
    ],
  },
  {
    title: '补齐最后几个字',
    words: [
      { word: 'サッカー', source: 'soccer', zh: '足球' },
      { word: 'ヌードル', source: 'noodle', zh: '面条' },
      { word: 'ノート', source: 'note', zh: '笔记本' },
      { word: 'タイヤ', source: 'tire', zh: '轮胎' },
      { word: 'スキル', source: 'skill', zh: '技能' },
      { word: 'ヲタク', source: 'otaku', zh: '御宅族' },
    ],
  },
]

export const DECODE_WORDS: DecodeWord[] = DECODE_GROUPS.flatMap((group) => group.words)

/** 易混字形里的一笔。key = 决定它是谁的那一笔（画深色 + 箭头标走向）。 */
export type Stroke = { d: string; key?: boolean }

export type ConfusableGlyph = {
  kana: string
  romaji: string
  /** 一句话的区别。 */
  tip: string
  /** 100 × 100 画布上的笔画骨架，路径方向就是书写方向。 */
  strokes: Stroke[]
}

export type ConfusableSet = { title: string; glyphs: ConfusableGlyph[] }

export const CONFUSABLES: ConfusableSet[] = [
  {
    title: 'シ 和 ツ',
    glyphs: [
      {
        kana: 'シ',
        romaji: 'shi',
        tip: '两点上下排，长笔从下往上提',
        strokes: [{ d: 'M22 26 L38 33' }, { d: 'M18 48 L34 55' }, { d: 'M24 84 Q58 78 82 32', key: true }],
      },
      {
        kana: 'ツ',
        romaji: 'tsu',
        tip: '两点左右排，长笔从上往下撇',
        strokes: [{ d: 'M24 26 L32 44' }, { d: 'M46 22 L54 40' }, { d: 'M82 22 Q76 62 30 86', key: true }],
      },
    ],
  },
  {
    title: 'ソ 和 ン',
    glyphs: [
      {
        kana: 'ソ',
        romaji: 'so',
        tip: '点朝下，长笔从上往下撇',
        strokes: [{ d: 'M26 24 L36 46' }, { d: 'M78 22 Q72 62 32 86', key: true }],
      },
      {
        kana: 'ン',
        romaji: 'n',
        tip: '点横躺，长笔从下往上提',
        strokes: [{ d: 'M20 30 L38 40' }, { d: 'M24 84 Q58 78 82 34', key: true }],
      },
    ],
  },
  {
    title: 'ク、ケ 和 タ',
    glyphs: [
      {
        kana: 'ク',
        romaji: 'ku',
        tip: '只有两笔，里面是空的',
        strokes: [{ d: 'M44 18 Q36 38 20 50' }, { d: 'M42 26 L76 26 Q72 62 36 88', key: true }],
      },
      {
        kana: 'ケ',
        romaji: 'ke',
        tip: '横线向右出头，再单独一撇',
        strokes: [{ d: 'M40 16 Q34 34 18 46' }, { d: 'M34 34 L86 34', key: true }, { d: 'M62 34 Q62 66 36 88' }],
      },
      {
        kana: 'タ',
        romaji: 'ta',
        tip: 'ク 的肚子里多一点',
        strokes: [{ d: 'M44 18 Q36 38 20 50' }, { d: 'M42 26 L76 26 Q72 62 36 88' }, { d: 'M38 48 L60 60', key: true }],
      },
    ],
  },
  {
    title: 'ア 和 マ',
    glyphs: [
      {
        kana: 'ア',
        romaji: 'a',
        tip: '第二笔是往左下的长撇',
        strokes: [{ d: 'M18 24 L80 24 Q70 40 54 48' }, { d: 'M48 36 Q50 66 26 88', key: true }],
      },
      {
        kana: 'マ',
        romaji: 'ma',
        tip: '第二笔是往右下的短点',
        strokes: [{ d: 'M16 26 L82 26 Q66 52 46 64' }, { d: 'M38 50 L58 76', key: true }],
      },
    ],
  },
]
