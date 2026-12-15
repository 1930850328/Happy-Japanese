/**
 * 预解析生肉语料：4 个频道 × 15 句 = 60 句。
 *
 * 为了让核心主场 100% 准确，语料用人工切分的紧凑标注（DSL）写成，
 * 加载时编译成和本地引擎同一份 LensAnalysisSchema：
 *
 *   空格        分 token
 *   [ … ]       定语块（接缝自动浮「·的」）
 *   (我)        被省略的主语
 *   词=解释     覆盖大白话
 *   干+片+片    尾巴拆片；片=解释 覆盖；片^0 取消高危，^p/^c/^n 指定高危
 *   …==整句意   整条尾巴倒着读的结果
 *   …~甲/乙/丙  口语缩约的标准形还原层
 */
import { buildSentence, fallbackWord, lookupPiece, lookupStem, lookupSuru, lookupWord, restoreOf, type Annotated } from './analyzer'
import { sentenceKeys } from './lens-utils'
import type { Danger, LensModifier, LensPiece, LensSentence, LensToken } from './types'

export type ChannelId = 'tweet' | 'anime' | 'game' | 'novel'

export const CHANNELS: { id: ChannelId | 'all'; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'tweet', label: '日推短句' },
  { id: 'anime', label: '动漫漫画' },
  { id: 'game', label: '游戏台词' },
  { id: 'novel', label: '轻小说长句' },
]

export const CHANNEL_LABEL: Record<ChannelId, string> = {
  tweet: '日推短句',
  anime: '动漫漫画',
  game: '游戏台词',
  novel: '轻小说长句',
}

type ProbeSpec = {
  /** 顶部抛出的中文悬念。 */
  q: string
  /** 决定答案的那一块（token 或拆片的字面）。 */
  a: string
  /** 答对后的一句话。 */
  ok: string
  /** 答对后允许退潮的高危键；缺省取答案块自身的键。 */
  keys?: string[]
}

type Spec = { id: string; src: string; seg: string; zh: string; probe?: ProbeSpec }

export type ProbeTarget = { token: number; piece?: number }

export type Probe = {
  q: string
  ok: string
  /** 所有算答对的落点（同一块在句中出现多次时都算）。 */
  accept: ProbeTarget[]
  /** 答对后允许退潮的高危键。 */
  keys: string[]
  answer: string
}

export type CorpusItem = {
  id: string
  channel: ChannelId
  /** 题材小标签。 */
  src: string
  sentence: LensSentence
  zh: string
  probe?: Probe
}

const DANGER_FLAG: Record<string, Danger | undefined> = { p: 'passive', c: 'causative', n: 'negflip', '0': undefined }

function splitFlag(raw: string): { body: string; flag?: string } {
  const at = raw.lastIndexOf('^')
  return at >= 0 ? { body: raw.slice(0, at), flag: raw.slice(at + 1) } : { body: raw }
}

function splitGloss(raw: string): { text: string; gloss?: string } {
  const at = raw.indexOf('=')
  return at >= 0 ? { text: raw.slice(0, at), gloss: raw.slice(at + 1) } : { text: raw }
}

function compileWord(raw: string): Annotated {
  const { body, flag } = splitFlag(raw)
  const { text, gloss } = splitGloss(body)
  const base = lookupWord(text) ?? fallbackWord(text)
  const token: LensToken = { ...base.token }
  if (gloss) {
    token.gloss = gloss
    if (!token.key && token.kind !== 'punct') token.key = `${token.kind === 'kanji' || token.kind === 'latin' ? 'x' : 'w'}:${text}`
  }
  if (!token.gloss && token.kind === 'kanji' && /[ぁ-ん]/.test(text)) {
    // 倒す / 笑う / 傷つける 这类原形：借词干表给一句大白话。
    const info = lookupStem(text)
    if (info.gloss) {
      token.gloss = info.gloss
      token.key = info.key ?? `x:${text}`
    }
  }
  if (flag !== undefined) {
    const danger = DANGER_FLAG[flag]
    if (danger) token.danger = danger
    else delete token.danger
  }
  return { token, meta: base.meta }
}

function compileTail(raw: string): Annotated {
  let body = raw
  let restore: string[] | undefined
  let whole: string | undefined
  const restoreAt = body.indexOf('~')
  if (restoreAt >= 0) {
    restore = body.slice(restoreAt + 1).split('/')
    body = body.slice(0, restoreAt)
  }
  const wholeAt = body.indexOf('==')
  if (wholeAt >= 0) {
    whole = body.slice(wholeAt + 2)
    body = body.slice(0, wholeAt)
  }
  const [stemRaw, ...pieceRaws] = body.split('+')
  const stemParts = splitGloss(stemRaw)
  const stemInfo = lookupStem(stemParts.text)
  const stemGloss = stemParts.gloss ?? stemInfo.gloss
  const stemKey = stemInfo.key ?? (stemParts.gloss ? `x:${stemParts.text}` : undefined)

  // 词干是纯汉字 / 片假名名词时，紧跟的第一片按「する」的变形来认（され = 被…）。
  const nounStem = !/[ぁ-ん]/.test(stemParts.text)
  let prevText = ''
  const pieces: LensPiece[] = pieceRaws.map((pieceRaw, order) => {
    const { body: pieceBody, flag } = splitFlag(pieceRaw)
    const { text, gloss } = splitGloss(pieceBody)
    const found = (order === 0 && nounStem ? lookupSuru(text) : null) ?? lookupPiece(text, prevText)
    prevText = text
    const piece: LensPiece = found ? { ...found } : { text, gloss: gloss ?? '', key: `t:${text}` }
    if (gloss) piece.gloss = gloss
    if (flag !== undefined) {
      const danger = DANGER_FLAG[flag]
      if (danger) {
        piece.danger = danger
      } else {
        // ^0：这一片在这里不是高危用法（例如 られ = 能），换成它自己的普通键。
        delete piece.danger
        piece.key = `t:${piece.gloss}`
      }
    }
    return piece
  })

  const danger = pieces.find((piece) => piece.danger)?.danger
  const token: LensToken = {
    text: stemParts.text + pieces.map((piece) => piece.text).join(''),
    kind: 'tail',
    stem: { text: stemParts.text, ...(stemGloss ? { gloss: stemGloss } : {}), ...(stemKey ? { key: stemKey } : {}) },
    pieces,
    ...(pieces.some((piece) => piece.neg) ? { neg: true } : {}),
    ...(danger ? { danger } : {}),
    ...(whole ? { whole } : {}),
    ...(stemInfo.falseFriend ? { falseFriend: stemInfo.falseFriend } : {}),
    ...(stemInfo.kata ? { kata: stemInfo.kata } : {}),
  }
  // 还原层：人工写了就用人工的，否则由各片的缩约规则自动拼。
  const restored = restore ?? restoreOf(stemParts.text, pieces)
  if (restored) token.restore = restored
  return { token, meta: {} }
}

function compile(spec: Spec, channel: ChannelId): CorpusItem {
  const items: Annotated[] = []
  const modifiers: LensModifier[] = []
  let ghost: string | null = null
  let openAt = -1
  for (const raw of spec.seg.split(/\s+/).filter(Boolean)) {
    if (raw === '[') {
      openAt = items.length
    } else if (raw === ']') {
      if (openAt >= 0 && items.length > openAt) modifiers.push({ start: openAt, end: items.length - 1 })
      openAt = -1
    } else if (/^\(.+\)$/.test(raw)) {
      ghost = raw.slice(1, -1)
    } else if (raw.includes('+')) {
      items.push(compileTail(raw))
    } else {
      items.push(compileWord(raw))
    }
  }
  const text = items.map((item) => item.token.text).join('')
  const sentence = { ...buildSentence(text, items, { modifiers, ghost }), zh: spec.zh }

  let probe: Probe | undefined
  if (spec.probe) {
    const { q, a, ok, keys } = spec.probe
    const accept: ProbeTarget[] = []
    const own = new Set<string>()
    sentence.tokens.forEach((candidate, token) => {
      if (candidate.text === a || candidate.stem?.text === a) {
        accept.push({ token })
        const ownKey = candidate.key ?? candidate.stem?.key
        if (ownKey) own.add(ownKey)
      }
      candidate.pieces?.forEach((part, piece) => {
        if (part.text !== a) return
        accept.push({ token, piece })
        if (part.key) own.add(part.key)
      })
    })
    if (accept.length > 0) probe = { q, ok, accept, keys: keys ?? [...own], answer: a }
  } else {
    // 没有人工悬念的假朋友句：自动出一道「哪个词在骗你」。
    const friends = sentence.tokens.map((candidate, token) => ({ candidate, token })).filter(({ candidate }) => candidate.falseFriend)
    if (friends.length > 0) {
      const first = friends[0].candidate
      probe = {
        q: '这句里哪个词长得像中文、意思却不一样？',
        ok: `${first.stem?.text ?? first.text} ≠ ${first.falseFriend?.not}，是「${first.falseFriend?.is}」。`,
        accept: friends.map(({ token }) => ({ token })),
        keys: [...new Set(friends.flatMap(({ candidate }) => candidate.key ?? candidate.stem?.key ?? []))],
        answer: first.text,
      }
    }
  }
  return { id: spec.id, channel, src: spec.src, sentence, zh: spec.zh, ...(probe ? { probe } : {}) }
}

/* ------------------------------------------------------------------ */
/* 语料                                                                */
/* ------------------------------------------------------------------ */

const TWEET: Spec[] = [
  { id: 't01', src: '日推 · 汉字密集', seg: '本日 は 全品 半額 、 送料 無料 です 。', zh: '今天全场半价，免运费。' },
  { id: 't02', src: '日推 · 汉字密集', seg: '新宿駅 で 人身事故 、 電車 が 全線 運休中 。', zh: '新宿站发生撞人事故，电车全线停运中。' },
  {
    id: 't03',
    src: '日推 · 上班日常',
    seg: '今日 の 会議 、 資料 の 準備 が 全然 間に合わ+なかった 。',
    zh: '今天的会，资料完全没来得及准备。',
  },
  {
    id: 't04',
    src: '日推 · 假朋友',
    seg: '明日 テスト な=是…（连接下文） のに 全然 勉強+し+て+ない==还没学 、 マジ で=…地 やばい 。',
    zh: '明天就考试了，我却完全没复习，真的要完。',
    probe: { q: '他是在说自己「很勉强」吗？点出那个骗人的词', a: '勉強', ok: '勉強 ≠ 勉强，是「学习」。他完全没复习。' },
  },
  {
    id: 't05',
    src: '日推 · 片假名密集',
    seg: 'コンビニ の 新作 スイーツ 、 コスパ 最強=最强+すぎ+て==强得过头 リピ 確定 。',
    zh: '便利店的新甜品，性价比强到离谱，回购定了。',
  },
  {
    id: 't06',
    src: '日推 · 片假名',
    seg: '(我) テンション 上がり=高涨+すぎ+て==高涨过头 昨日 ほとんど 寝+られ=能^0+なかった==没能睡着 。',
    zh: '兴奋过头了，昨晚几乎没能睡着。',
  },
  {
    id: 't07',
    src: '日推 · 「被」的陷阱',
    seg: '(我) 電車 で 隣 の 人 に 足 を 踏ま=踩+れ+た==被踩了 のに 、 謝ら=道歉+れ+なかった==没被道歉 。',
    zh: '在电车上被旁边的人踩了脚，对方却没道歉。',
    probe: { q: '是谁踩了谁？点出表示「被」的那一块', a: 'れ', ok: '踏ま＋れ＝被踩。被踩的是「我」。' },
  },
  {
    id: 't08',
    src: '日推 · 否定反转',
    seg: '(我) 行き=去+たく+ない==不想去 わけじゃない けど 、 今日 は 無理 。',
    zh: '也不是不想去，只是今天不行。',
    probe: { q: '他到底想不想去？点出把否定又翻回来的那块', a: 'わけじゃない', ok: 'ない＋わけじゃない＝并不是不想。他想去。' },
  },
  {
    id: 't09',
    src: '日推 · 否定反转',
    seg: '財布 に 千円 しか 入っ=装着+て+なかった==没装着 。',
    zh: '钱包里只有一千日元。',
    probe: { q: '钱包是空的吗？点出让否定变成「只有」的词', a: 'しか', ok: 'しか…ない＝只有。钱包里有一千日元。' },
  },
  {
    id: 't10',
    src: '日推 · 长定语',
    seg: '[ 昨日 友達 に 勧め=推荐+られ=被+た==被推荐了 ] 店 の ラーメン 、 普通に 美味し+かった==好吃来着 。',
    zh: '昨天朋友推荐的那家店的拉面，还真挺好吃。',
  },
  { id: 't11', src: '日推 · 周末吐槽', seg: 'やっと 金曜日 。 今週 は 本当に 長+かった==好长啊 。', zh: '终于到周五了。这周真的好漫长。' },
  {
    id: 't12',
    src: '日推 · 通勤吐槽',
    seg: '電車 が 遅れ=晚点+て+る==正晚点着 せい で 、 また 遅刻=迟到+し+そう==好像要迟到 。',
    zh: '都怪电车晚点，又要迟到了。',
  },
  {
    id: 't13',
    src: '日推 · 「被」的陷阱',
    seg: '(我) この アニメ 、 最終回 で 泣か+される=被弄得…==被弄哭 とは=居然会… 思わ+なかった==没想到 。',
    zh: '没想到会被这部动画的最后一集弄哭。',
    probe: { q: '哭的是谁？点出表示「被弄得…」的那一块', a: 'される', ok: '泣か＋される＝被弄哭。哭的是「我」。' },
  },
  {
    id: 't14',
    src: '日推 · 口语缩约',
    seg: '(我) ダイエット 中 な=是…（连接下文） のに 、 深夜 に ラーメン 食べ+ちゃっ+た==吃掉了（糟） 。',
    zh: '明明在减肥，深夜还是把拉面吃了。',
  },
  {
    id: 't15',
    src: '日推 · 自嘲',
    seg: '明日 こそ 早く 起きる=起床 って 、 毎日 言っ+て+る==一直在说 気がする 。',
    zh: '「明天一定早起」这话，感觉我每天都在说。',
  },
]

const ANIME: Spec[] = [
  {
    id: 'a01',
    src: '少年漫画 · 口语缩约',
    seg: '(我) そんな こと 言っ+て+ねぇ+っつって+ん+だろ==都说了我没说过~言ってない/と言っている/のだろう ！',
    zh: '我都说了我没说过那种话！',
  },
  {
    id: 'a02',
    src: '少年漫画 · 口语缩约',
    seg: 'マジ で=…地 やばい って=我跟你说 、 これ じゃ 間に合わ+なく+なっ+ちゃう==会变得赶不上~間に合わなくなってしまう よ ！',
    zh: '真的糟了，这样下去会赶不上的！',
  },
  { id: 'a03', src: '少年漫画 · 对白', seg: 'お前 を 倒す=打倒 の=…的（人） は 、 この 俺 だ ！', zh: '打倒你的人，就是我！' },
  {
    id: 'a04',
    src: '动画 · 长尾巴',
    seg: '(我) あの 時 、 ちゃんと 言っ+て+おけ+ば+よかった==要是先说了就好了 。',
    zh: '那时候，要是好好说出口就好了。',
  },
  {
    id: 'a05',
    src: '校园番 · 「被逼着」的陷阱',
    seg: '(我) 先輩 に 無理やり 歌わ+され=被逼着+た==被逼着唱了 。',
    zh: '被前辈硬逼着唱了歌。',
    probe: { q: '他是自愿唱的吗？点出表示「被迫」的那一块', a: 'され', ok: '歌わ＋され＝被逼着唱。不是自愿的。' },
  },
  {
    id: 'a06',
    src: '少年漫画 · 长定语',
    seg: '[ 俺 の 仲間 を 傷つける ] やつ は 、 絶対に 許さ+ねぇ==绝不饶恕~許さない ！',
    zh: '伤害我伙伴的家伙，我绝不饶恕！',
  },
  {
    id: 'a07',
    src: '恋爱番 · 否定反转',
    seg: '(我) 別に あんた の ため に 作っ+た わけじゃない んだ から=因为（别误会） ね ！',
    zh: '才不是特地为你做的呢！',
  },
  {
    id: 'a08',
    src: '恋爱番 · 拟声词',
    seg: 'ドキドキ+し+すぎ+て==心跳过头 、 心臓 が 止まり+そう==好像要停 だった 。',
    zh: '心跳得太厉害，心脏都快要停了。',
  },
  {
    id: 'a09',
    src: '日常番 · 「被逼着」的陷阱',
    seg: '[ 母 に 毎日 野菜 を 食べ+させ+られ+て+いる==一直被逼着吃 ] 弟 が 、 少し かわいそう だ 。',
    zh: '每天被妈妈逼着吃蔬菜的弟弟，有点可怜。',
    probe: { q: '每天吃蔬菜的到底是谁？', a: '弟', ok: 'させ＋られ＝被逼着做。吃的是弟弟。', keys: ['t:让…做', 't:られ'] },
  },
  {
    id: 'a10',
    src: '动画 · 对白',
    seg: '泣く な=别… って 言わ+れ+ても==即使被这么说 、 涙 が 勝手に 出+て+くる==自己冒出来 んだ 。',
    zh: '就算叫我别哭，眼泪还是自己流出来啊。',
  },
  { id: 'a11', src: '少年漫画 · 对白', seg: 'お前 は もう 一人 じゃない 。 俺たち が いる だろ 。', zh: '你已经不是一个人了。不是还有我们吗。' },
  {
    id: 'a12',
    src: '少年漫画 · 口语缩约',
    seg: '何 やっ+て+ん==在干（什么） だ=（质问语气） よ 、 早く 逃げろ=快逃！（命令） って 言っ+て+る==一直在说 だろ ！',
    zh: '你在干什么啊，我不是叫你快逃吗！',
  },
  {
    id: 'a13',
    src: '动画 · 长尾巴',
    seg: '信じ+て+くれ=肯为我+なくても==就算不肯信 いい 。 それでも 俺 は 行く=去 。',
    zh: '你不相信我也没关系。即便如此我也要去。',
  },
  {
    id: 'a14',
    src: '校园番 · 「被」的陷阱',
    seg: '(我) 先生 に 怒ら=发火+れる==被骂 か と 思っ+たら==刚以为…结果 、 逆に 褒め+られ=被+た==被夸了 。',
    zh: '还以为会被老师骂，结果反而被夸了。',
    probe: { q: '最后是挨骂了，还是被夸了？点出真正发生的那一块', a: '褒められた', ok: '怒られる 只是「以为」；褒め＋られ＋た＝被夸了。', keys: ['t:られ'] },
  },
  {
    id: 'a15',
    src: '恋爱番 · 告白',
    seg: '(我) ずっと 言え=能说+なかった==一直没能说 けど 、 本当は あなた の こと=（你）这个人 が 好き でした 。',
    zh: '一直没能说出口，其实我喜欢你。',
  },
]

const GAME: Spec[] = [
  { id: 'g01', src: '游戏 · 界面', seg: 'セーブ データ を ロード+し+ます==要读取 か ？', zh: '要读取存档吗？' },
  {
    id: 'g02',
    src: '游戏 · 界面',
    seg: 'レベル が 足り=够+ない ため 、 この クエスト を 受注=接任务+でき+ません==不能接 。',
    zh: '等级不够，无法接取这个任务。',
  },
  {
    id: 'g03',
    src: '手游 · 玩家黑话',
    seg: 'ガチャ で SSR=最高稀有度 を 引く=抽 まで リセマラ を やめ+られ=能^0+ない==停不下来 。',
    zh: '抽到 SSR 之前，刷初始号根本停不下来。',
  },
  {
    id: 'g04',
    src: '游戏 · 强调词',
    seg: '[ ガチ で=…地 強い ] ボス に ワンパン+され+て==被一拳秒了 、 マジ で=…地 心 が 折れ=折断+た==折了（崩了） 。',
    zh: '被真·强的头目一拳秒了，心态真的崩了。',
  },
  {
    id: 'g05',
    src: '游戏 · 技能说明',
    seg: 'HP が 30％ 以下 に なる と=一…就 、 攻撃力 が 大幅に 上昇+する 。',
    zh: 'HP 降到 30% 以下时，攻击力大幅上升。',
  },
  { id: 'g06', src: '游戏 · 道具说明', seg: 'この アイテム は 一度 使う と=一…就 なくなり+ます 。', zh: '这个道具用一次就会消失。' },
  {
    id: 'g07',
    src: 'RPG · 「被」的陷阱',
    seg: '勇者 よ 、 [ 魔王 に 奪わ+れ+た==被夺走了 ] 光 を 取り戻し+て+くれ=给我…吧==给我夺回来吧 。',
    zh: '勇者啊，把被魔王夺走的光夺回来吧。',
    probe: { q: '光是被谁夺走的？', a: '魔王', ok: '魔王に＋奪わ＋れ＝被魔王夺走。', keys: ['t:被…'] },
  },
  {
    id: 'g08',
    src: '游戏 · 片假名密集',
    seg: 'スキル の クールタイム 中 は 、 ダッシュ で キャンセル+でき+ない==不能取消 。',
    zh: '技能冷却期间，不能用冲刺取消。',
  },
  { id: 'g09', src: 'RPG · 台词', seg: 'ここ は 俺 に 任せ=交给+て 、 先に 行け=走！（命令） ！', zh: '这里交给我，你们先走！' },
  {
    id: 'g10',
    src: '游戏 · 玩家吐槽',
    seg: 'バグ じゃない なら 、 この ドロップ 率 は どう 考え+ても==即使想 おかしい 。',
    zh: '如果不是 Bug，这掉落率怎么想都不对劲。',
  },
  { id: 'g11', src: '手游 · 公告', seg: 'メンテナンス の ため 、 現在 ログイン+でき+ません==不能登录 。', zh: '由于维护，目前无法登录。' },
  {
    id: 'g12',
    src: '手游 · 界面',
    seg: 'スタミナ が 足り=够+ません 。 回復 アイテム を 使用+し+ます==要使用 か ？',
    zh: '体力不足。要使用恢复道具吗？',
  },
  {
    id: 'g13',
    src: 'RPG · 「被」的陷阱',
    seg: '仲間 が 倒さ=打倒+れる==被打倒 と=一…就 、 この スキル は 発動+し+なく+なる==变得不发动 。',
    zh: '伙伴一旦被打倒，这个技能就不再发动。',
    probe: { q: '什么情况下技能会失效？点出表示「被」的那一块', a: 'れる', ok: '倒さ＋れる＝被打倒。伙伴倒下，技能就失效。' },
  },
  {
    id: 'g14',
    src: '游戏 · 玩家吐槽',
    seg: 'この ボス 、 [ 初見 じゃ 絶対に 勝て=能赢+ない==赢不了 ] やつ だ 。',
    zh: '这个头目，是那种第一次见绝对打不过的家伙。',
  },
  {
    id: 'g15',
    src: '手游 · 玩家黑话',
    seg: '(我) イベント 限定 キャラ が 出る=出现 まで 、 ガチャ を 回し=转+続け+た==一直在抽 。',
    zh: '活动限定角色出来之前，我一直在抽卡。',
  },
]

const NOVEL: Spec[] = [
  {
    id: 'n01',
    src: '轻小说 · 长定语',
    seg: '(我) [ 昨日 駅 で 偶然 会っ+た ] [ 昔 好き だった ] 人 の 名前 を どうしても 思い出+せ=能^0+なかった==没能想起来 。',
    zh: '昨天在车站偶然遇到的、以前喜欢过的人，名字怎么也没能想起来。',
    probe: { q: '他最后想起那个名字了吗？', a: 'なかった', ok: '句尾 なかった＝没。他没想起来。' },
  },
  {
    id: 'n02',
    src: '轻小说 · 假朋友',
    seg: '[ 誰 に も 読ま+れ+ない==不被读 はず だった ] 手紙 が 、 十年後 に 彼女 の 手 に 届い=送到+た 。',
    zh: '那封本该没人读到的信，十年后送到了她手里。',
    probe: { q: '十年后到她手里的是什么？别被汉字骗了', a: '手紙', ok: '手紙 ≠ 手纸，是「信」。' },
  },
  {
    id: 'n03',
    src: '轻小说 · 长定语',
    seg: '[ 窓 の 外 に 広がる=铺开 ] 灰色 の 空 を 見上げ+ながら 、 彼 は 小さく ため息 を つい+た 。',
    zh: '他仰望着窗外铺开的灰色天空，轻轻叹了口气。',
  },
  {
    id: 'n04',
    src: '轻小说 · 长定语',
    seg: '[ 彼女 が 笑わ+なく+なっ+た==变得不笑了 ] 理由 を 、 僕 は まだ 誰 に も 聞け=能问+ずに+いる==一直没能问 。',
    zh: '她不再笑的理由，我至今没能向任何人问出口。',
  },
  {
    id: 'n05',
    src: '轻小说 · 否定反转',
    seg: '[ 言わ+なければならない==必须说 ] こと ほど 、 言え=能说+ない==说不出 まま 時間 だけ が 過ぎ+て+いく==不断过去 。',
    zh: '越是非说不可的话，越是说不出口，只有时间不断流逝。',
    probe: {
      q: '这些话该不该说？点出看着像否定、其实是「必须」的那块',
      a: 'なければならない',
      ok: 'なければ＋ならない＝不说不行＝必须说。',
    },
  },
  {
    id: 'n06',
    src: '异世界 · 「被」的陷阱',
    seg: '魔法 が 使え=能用+ない==不能用 という だけ で 、 この 世界 で は 人 として 扱わ+れ+ない==不被对待 。',
    zh: '仅仅因为不会用魔法，在这个世界就不被当人对待。',
  },
  {
    id: 'n07',
    src: '轻小说 · 长尾巴',
    seg: 'あの 日 から ずっと 、 妹 は 僕 と 目 を 合わせ=对上+て+くれ=肯为我+なく+なっ+た==变得不肯对视了 。',
    zh: '从那天起，妹妹就再也不肯和我对视了。',
  },
  {
    id: 'n08',
    src: '轻小说 · 假朋友',
    seg: '[ 大丈夫 だ と 笑う ] 彼 の 顔色 が 、 全然 大丈夫 そう に=…地 見え=看起来+なかった==看起来不 。',
    zh: '笑着说「没事」的他，脸色看起来一点都不像没事。',
  },
  {
    id: 'n09',
    src: '轻小说 · 「被逼着」的陷阱',
    seg: '結局 、 僕 は 何も 知ら+され=被告知+ない==没被告知 まま 、 あの 町 を 離れる こと に なっ+た==定下来了 。',
    zh: '结果，我什么都没被告知，就这样要离开那座小镇了。',
    probe: { q: '他知道内情吗？点出「被告知」的那一块', a: 'され', ok: '知ら＋され＋ない＝没被告知。他什么都不知道。' },
  },
  {
    id: 'n10',
    src: '轻小说 · 长句',
    seg: 'もし 世界 が 明日 終わる としても 、 今日 の 夕飯 は 君 と 食べ+たい==想吃 。',
    zh: '就算世界明天终结，今天的晚饭也想和你一起吃。',
  },
  {
    id: 'n11',
    src: '轻小说 · 假朋友',
    seg: '[ あの 夏 に 交わし+た==许下了 ] 約束 を 、 彼 は もう 覚え=记得+て+い+ない==已经不记得 の=（推测语气） かもしれない 。',
    zh: '那个夏天许下的约定，他也许已经不记得了。',
  },
  {
    id: 'n12',
    src: '轻小说 · 「被」的陷阱',
    seg: '(我) 誰 に も 必要 と=当作 さ+れ+て+い+ない==没被（当作需要） と 思う と=一…就 、 胸 が 苦しく=难受 なっ+た 。',
    zh: '一想到自己不被任何人需要，胸口就难受起来。',
    probe: { q: '这里是「需要别人」，还是「被别人需要」？点出那一块', a: 'れ', ok: '必要と＋さ＋れ＝被需要。没有人需要「我」。' },
  },
  {
    id: 'n13',
    src: '轻小说 · 长定语',
    seg: '[ 泣き+たく+なる==变得想哭 ほど 優しい ] 声 で 、 母 は 「 おかえり 」 と 言っ+た 。',
    zh: '妈妈用温柔得让人想哭的声音说了句「欢迎回来」。',
  },
  {
    id: 'n14',
    src: '轻小说 · 心理描写',
    seg: '(我) 嘘 を つく=说（谎） つもり は なかった=没有（过去） 。 ただ 、 本当 の こと が 言え=能说+なかった==没能说出 だけ だ 。',
    zh: '我没打算撒谎。只是没能说出真话而已。',
  },
  {
    id: 'n15',
    src: '异世界 · 开场',
    seg: '(我) 気づい+たら==一回过神 、 [ 知ら+ない==不认识 ] 天井 を 見上げ+て+い+た==正仰望着 。',
    zh: '回过神来，我正仰望着陌生的天花板。',
  },
]

const GROUPS: [ChannelId, Spec[]][] = [
  ['tweet', TWEET],
  ['anime', ANIME],
  ['game', GAME],
  ['novel', NOVEL],
]

export const CORPUS: CorpusItem[] = GROUPS.flatMap(([channel, specs]) => specs.map((spec) => compile(spec, channel)))

export const CORPUS_BY_ID: Map<string, CorpusItem> = new Map(CORPUS.map((item) => [item.id, item]))

/** 每句包含哪些 Known Map 键（回流挑句用）。 */
export const CORPUS_KEYS: Map<string, Set<string>> = new Map(CORPUS.map((item) => [item.id, new Set(sentenceKeys(item.sentence))]))

/** 「透镜」视图的一键示例。 */
export const PASTE_EXAMPLES: { label: string; text: string }[] = [
  { label: '推特', text: '今日も残業で終電逃した。マジで会社辞めたい。でも明日は給料日だから我慢する。' },
  { label: '游戏对话', text: '勇者よ、目覚めなさい。この世界はもうすぐ闇に飲み込まれてしまう。セーブしますか？' },
  {
    label: '轻小说',
    text: '彼女が最後に残した手紙を、僕はまだ開けられないでいる。読んでしまったら、本当に終わってしまう気がしたからだ。',
  },
  { label: '歌词', text: '君がいない夜を何度も越えて、忘れられない言葉だけが胸に残ってる。' },
]
