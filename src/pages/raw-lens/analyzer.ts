/**
 * 生肉透镜 · 结构化句法分析引擎（纯前端、零后端、同步 0ms）。
 *
 * 流程：分句 → 全句最小代价切分（词库边 + 汉字词干/送假名/尾巴拆片边 + 未知边）
 *      → 结构标注（句尾谓语 / 否定 / 定语块 / 省略主语 / を）。
 *
 * 同一份 LensAnalysisSchema 也是 `/api/lens-parse` LLM 增强接口的返回契约：
 * 配了 VITE_LENS_PARSE_ENDPOINT 才会去请求，任何失败都静默降级回本地结果。
 */
import { A_ROW, E_ROW, I_ROW, O_ROW, isHiragana, isKanji, isKatakana, isLatin, toRomaji } from './kana'
import {
  FALSE_FRIENDS,
  GLUE,
  KANA_WORDS,
  KANJI_WORDS,
  KATA_WORDS,
  NEEDS_NEXT_FORMS,
  TAIL_ATOMS,
  VERB_KANJI,
  type FalseFriendEntry,
  type GlueEntry,
  type KanaWordEntry,
  type KanjiWordEntry,
  type KataEntry,
  type TailAtom,
} from './lexicon'
import {
  LENS_SCHEMA_VERSION,
  isLensAnalysis,
  type Danger,
  type KataTag,
  type LensAnalysis,
  type LensModifier,
  type LensPiece,
  type LensSentence,
  type LensToken,
} from './types'

/* ------------------------------------------------------------------ */
/* 词库索引                                                            */
/* ------------------------------------------------------------------ */

type LexHit =
  | { src: 'glue'; form: string; entry: GlueEntry }
  | { src: 'kana'; form: string; entry: KanaWordEntry }
  | { src: 'kanji'; form: string; entry: KanjiWordEntry }
  | { src: 'ff'; form: string; entry: FalseFriendEntry }
  | { src: 'kata'; form: string; entry: KataEntry }

const LEX_INDEX = new Map<string, LexHit[]>()

function addHit(hit: LexHit) {
  const head = hit.form[0]
  const bucket = LEX_INDEX.get(head)
  if (bucket) bucket.push(hit)
  else LEX_INDEX.set(head, [hit])
}

for (const entry of GLUE) for (const form of entry.forms) addHit({ src: 'glue', form, entry })
for (const entry of KANA_WORDS) for (const form of entry.forms) addHit({ src: 'kana', form, entry })
for (const entry of KANJI_WORDS) for (const form of entry.forms) addHit({ src: 'kanji', form, entry })
for (const entry of FALSE_FRIENDS) for (const form of entry.forms) addHit({ src: 'ff', form, entry })
for (const entry of KATA_WORDS) addHit({ src: 'kata', form: entry.word, entry })

const KATA_BY_WORD = new Map(KATA_WORDS.map((entry) => [entry.word, entry]))
const KANA_FORMS = new Set(KANA_WORDS.flatMap((entry) => entry.forms))

type AtomForm = { atom: TailAtom; form: string }

/** 长的优先；同样长时，带前置条件的（更具体的）优先。 */
const ATOM_FORMS: AtomForm[] = TAIL_ATOMS.flatMap((atom) => atom.forms.map((form) => ({ atom, form }))).sort(
  (a, b) => b.form.length - a.form.length || Number(!!b.atom.after) - Number(!!a.atom.after),
)

/** 无上下文时按字面查：优先不带前置条件的通用规则。 */
const ATOM_BY_FORM = new Map<string, TailAtom>()
for (const { atom, form } of ATOM_FORMS) if (!atom.after && !ATOM_BY_FORM.has(form)) ATOM_BY_FORM.set(form, atom)
for (const { atom, form } of ATOM_FORMS) if (!ATOM_BY_FORM.has(form)) ATOM_BY_FORM.set(form, atom)

/** て 后面专用的规则（てた＝ていた 这类缩约）。 */
const TE_ATOM_BY_FORM = new Map<string, TailAtom>()
for (const { atom, form } of ATOM_FORMS) if (atom.after === 'te' && !TE_ATOM_BY_FORM.has(form)) TE_ATOM_BY_FORM.set(form, atom)

const TE_END = /^(て|で|っつって|つって|ないで)$/

const TOKU_RESTORE: Record<string, string> = { とく: 'ておく', とい: 'ておい', とけ: 'ておけ', とっ: 'ておい' }

/** 缩约 → 标准形要跟着活用走：ちゃっ → てしまっ，不是 てしまう。 */
function restoredForm(atom: TailAtom, form: string): string | undefined {
  if (!atom.restore) return undefined
  if (atom.key === 'c:ちゃう') return `てしま${form.slice(2)}`
  if (atom.key === 'c:じゃう') return `でしま${form.slice(2)}`
  if (atom.key === 'c:とく') return TOKU_RESTORE[form] ?? atom.restore
  return atom.restore
}

function pieceFromAtom(atom: TailAtom, text: string): LensPiece {
  const restore = restoredForm(atom, text)
  return {
    text,
    gloss: atom.gloss,
    key: atom.key,
    ...(atom.neg ? { neg: true } : {}),
    ...(atom.danger ? { danger: atom.danger } : {}),
    ...(restore ? { restore } : {}),
  }
}

/* ------------------------------------------------------------------ */
/* 内部 token（带结构标注需要的元信息）                                 */
/* ------------------------------------------------------------------ */

type Meta = {
  /** 能给后面的名词当定语的「原形」谓语。 */
  plain?: boolean
  /** 能被定语修饰的名词。 */
  nominal?: boolean
  /** 分句边界（て形、条件等）。 */
  chain?: boolean
  /** 人称。 */
  pronoun?: boolean
  unknown?: boolean
}

export type Annotated = { token: LensToken; meta: Meta }

type Edge = { end: number; cost: number; item: Annotated | null }

const FINAL_PARTICLES = 'ねよなわぞぜさ'
const ADJ_KANJI = '早速高低強弱近遠深浅長短軽重多少良悪暗明固硬薄厚若古新広狭太細安白黒赤青暑寒熱冷甘辛苦痛怖眠酷凄偉汚臭遅丸鋭鈍旨小大楽嬉悲寂美優難'
const NASAL_I_KANJI = '泳急脱騒嗅漕稼防注継研剥扇'
const OKURI_BLOCK_HEAD = 'をはへのやもとでゃゅょぁぃぅぇぉ'
const PARTICLE_OKURI = 'がにでともはのや'
const I_END_ATOMS = new Set(['ない', 'たい', 'いい', 'やすい', 'にくい', 'っぽい', 'ほしい', 'くない', 'ねぇ', 'ねえ'])

function charClass(ch: string | undefined): 'end' | 'kanji' | 'hira' | 'kata' | 'latin' | 'space' | 'punct' {
  if (ch === undefined) return 'end'
  if (ch === ' ' || ch === '　' || ch === '\t') return 'space'
  if (isKanji(ch)) return 'kanji'
  if (isHiragana(ch)) return 'hira'
  if (isKatakana(ch)) return 'kata'
  if (isLatin(ch)) return 'latin'
  return 'punct'
}

function isFinalBoundary(text: string, end: number): boolean {
  const ch = text[end]
  const cls = charClass(ch)
  if (cls === 'end' || cls === 'punct' || cls === 'space') return true
  if (FINAL_PARTICLES.includes(ch)) return isFinalBoundary(text, end + 1)
  return text.startsWith('って', end)
}

/* ------------------------------------------------------------------ */
/* 尾巴拆片                                                            */
/* ------------------------------------------------------------------ */

type TailCtx = { prevText: string; prevIsAtom: boolean; first: boolean; stemKanji?: string }

function atomAllowed(atom: TailAtom, form: string, ctx: TailCtx, text: string, pos: number): boolean {
  const last = ctx.prevText[ctx.prevText.length - 1] ?? ''
  switch (atom.after) {
    case 'te':
      if (!(ctx.prevIsAtom && TE_END.test(ctx.prevText))) return false
      break
    case 'i':
      if (!(I_ROW + E_ROW).includes(last)) return false
      break
    case 'a':
      if (!A_ROW.includes(last)) return false
      break
    case 'e':
      if (!E_ROW.includes(last)) return false
      break
    case 'o':
      if (!O_ROW.includes(last)) return false
      break
    case 'nasal':
      if (ctx.prevIsAtom) return false
      if (!(last === 'ん' || (last === 'い' && !!ctx.stemKanji && NASAL_I_KANJI.includes(ctx.stemKanji)))) return false
      break
    case 'stem':
      if (!ctx.first) return false
      break
    case 'ku':
      if (last !== 'く') return false
      if (!ctx.prevIsAtom && !(ADJ_KANJI.includes(ctx.stemKanji ?? '') || /[しさき]く$/.test(ctx.prevText))) return false
      break
    case 'ba':
      if (!(ctx.prevIsAtom && last === 'ば')) return false
      break
    default:
      break
  }
  // ない / たい 这类「い」结尾的片后面不会直接接 た / て。
  if (ctx.prevIsAtom && I_END_ATOMS.has(ctx.prevText) && /^[たてだで]/.test(form)) return false
  // 「てん」只在 んだ/んの/んじゃ 前面才是「ている」的缩约。
  if (form === 'ん' && !'だでのじ'.includes(text[pos + 1] ?? '')) return false
  // 命令的「ろ」后面只会跟句尾、よ、って、と。
  if (form === 'ろ' && charClass(text[pos + 1]) === 'hira' && !'よっと'.includes(text[pos + 1])) return false
  // て 后面的「る」必须真的收尾（してる。），否则多半是别的词。
  if (form === 'る' && charClass(text[pos + 1]) === 'hira' && !'のんなよねかとけしだっ'.includes(text[pos + 1])) return false
  return true
}

type TailParse = { pieces: LensPiece[]; end: number }

/**
 * 从 start 起尽量长地拆出一串尾巴。带回溯：「てもらえない」不能被贪心的「ても」截断。
 * 不能收尾的片（なっ、い、しまっ…）后面没东西时整条分支作废。
 */
function parseAtoms(text: string, start: number, seed: TailCtx): TailParse {
  const memo = new Map<string, TailParse>()
  const search = (pos: number, ctx: TailCtx, depth: number): TailParse => {
    const memoKey = `${pos}|${ctx.prevText}|${ctx.prevIsAtom ? 1 : 0}|${ctx.first ? 1 : 0}`
    const cached = memo.get(memoKey)
    if (cached) return cached
    let best: TailParse = { pieces: [], end: pos }
    if (depth < 10) {
      for (const candidate of ATOM_FORMS) {
        if (!text.startsWith(candidate.form, pos)) continue
        if (!atomAllowed(candidate.atom, candidate.form, ctx, text, pos)) continue
        const rest = search(
          pos + candidate.form.length,
          { prevText: candidate.form, prevIsAtom: true, first: false, stemKanji: seed.stemKanji },
          depth + 1,
        )
        const dangling = candidate.atom.needsNext || NEEDS_NEXT_FORMS.has(candidate.form)
        if (dangling && rest.pieces.length === 0) continue
        if (rest.end > best.end) best = { pieces: [pieceFromAtom(candidate.atom, candidate.form), ...rest.pieces], end: rest.end }
      }
    }
    memo.set(memoKey, best)
    return best
  }
  return search(start, seed, 0)
}

const PLAIN_END = /(た|だ|ない|なかった|る|たい|い|う|ねぇ)$/
const CHAIN_END = /(て|で|ば|たら|だら|たり|だり|ながら|ても|でも|なくて|ないで|ずに|ず)$/

function tailMeta(pieces: LensPiece[]): Meta {
  const last = pieces[pieces.length - 1]
  if (!last) return {}
  if (CHAIN_END.test(last.text)) return { chain: true }
  if (/(ます|ません|ませんでした|ましょう)$/.test(last.text)) return {}
  if (last.text === 'だ' && last.key !== 'g:た') return {}
  return PLAIN_END.test(last.text) ? { plain: true } : {}
}

export function restoreOf(stem: string, pieces: LensPiece[]): string[] | undefined {
  if (!pieces.some((piece) => piece.restore)) return undefined
  const segments: string[] = [stem]
  for (const piece of pieces) {
    if (piece.key === 'c:っつって') segments.push(piece.restore ?? piece.text)
    else segments[segments.length - 1] += piece.restore ?? piece.text
  }
  return segments
}

function makeTail(
  stemText: string,
  stemGloss: string | undefined,
  stemKey: string | undefined,
  pieces: LensPiece[],
  extra?: Partial<LensToken>,
): Annotated {
  const restore = restoreOf(stemText, pieces)
  const token: LensToken = {
    text: stemText + pieces.map((piece) => piece.text).join(''),
    kind: 'tail',
    stem: { text: stemText, ...(stemGloss ? { gloss: stemGloss } : {}), ...(stemKey ? { key: stemKey } : {}) },
    pieces,
    ...(pieces.some((piece) => piece.neg) ? { neg: true } : {}),
    ...(restore ? { restore } : {}),
    ...extra,
  }
  const danger = pieces.find((piece) => piece.danger)?.danger
  if (danger && !token.danger) token.danger = danger
  return { token, meta: tailMeta(pieces) }
}

/* ------------------------------------------------------------------ */
/* 汉字词干 + 送假名 + 尾巴                                             */
/* ------------------------------------------------------------------ */

function okuriAllowed(okuri: string): boolean {
  if (okuri === '') return true
  if (![...okuri].every(isHiragana)) return false
  const head = okuri[0]
  if (OKURI_BLOCK_HEAD.includes(head) || okuri.includes('を')) return false
  if (head === 'に') return false
  if (head === 'が' && !'るりっられろ'.includes(okuri[1] ?? '')) return false
  if (/[だでへ]/.test(okuri)) return false
  // っ / ん 只能出现在送假名的最后一拍；「ん」结尾只认 読ん / 楽しん 这两种形状（見たん＋だ 不算）。
  if (/[っん]./.test(okuri)) return false
  // 中间夹着 る / う / ろ：那是「原形 + って」「命令形 + って」，不是送假名（起きるって、逃げろって）。
  if (/[るうろ]./.test(okuri)) return false
  if (okuri.endsWith('ん') && okuri !== 'ん' && !okuri.endsWith('しん')) return false
  return true
}

/** 汉字后面可以直接接 て / た / ない 的一段动词（見て、出た、来ない）。其余动词必有送假名。 */
const BARE_STEM_KANJI = '見出寝着得似煮居経来射干'
/** 没有送假名时，只有这些形容词式的尾巴才能直接跟在汉字后面（高かった、強すぎ、最強すぎ）。 */
const BARE_OK_KEYS = new Set(['t:かった', 't:くて', 't:すぎる', 'g:そう', 't:っぽい'])

/** 送假名后面还要接尾巴时，最后一拍必须像个活用词尾。 */
function okuriTakesTail(okuri: string, stemKanji: string): 'any' | 'volitional' | null {
  if (okuri === '') return 'any'
  const last = okuri[okuri.length - 1]
  if (last === 'っ' || last === 'ん') return 'any'
  if ((I_ROW + A_ROW + E_ROW).includes(last)) return 'any'
  if (O_ROW.includes(last)) return 'volitional'
  if (last === 'く' && (ADJ_KANJI.includes(stemKanji) || /[しさき]く$/.test(okuri))) return 'any'
  return null
}

function dictForm(okuri: string, stemKanji: string): 'verb' | 'adj' | 'adverb' | null {
  if (okuri === '') return null
  if (okuri.length >= 2 && KANA_FORMS.has(okuri)) return null
  if (/^(し|さ|き|か|らか|っぽ)?い$/.test(okuri)) return 'adj'
  if (okuri === 'く' && ADJ_KANJI.includes(stemKanji)) return 'adverb'
  if (/^(し|さ|き)く$/.test(okuri)) return 'adverb'
  if (okuri.length === 1) return 'うくぐすつぬぶむる'.includes(okuri) ? 'verb' : null
  const last = okuri[okuri.length - 1]
  const before = okuri[okuri.length - 2]
  // 两拍：食べる / 終わる / 落とす / 楽しむ；三拍只认 生まれる / 聞こえる 这种「…る」。
  if (okuri.length === 2 && 'うくぐすつぬぶむる'.includes(last) && (E_ROW + I_ROW + A_ROW + 'こごとそ').includes(before)) return 'verb'
  if (okuri.length === 3 && last === 'る' && (E_ROW + I_ROW + A_ROW).includes(before)) return 'verb'
  return null
}

type StemSeed = {
  text: string
  gloss?: string
  key?: string
  /** 已知是动词/形容词词干（词库收录）。 */
  known?: boolean
  extra?: Partial<LensToken>
}

function stemEdges(text: string, start: number, seed: StemSeed, runLength: number, baseCost: number): Edge[] {
  const edges: Edge[] = []
  const after = start + seed.text.length
  if (charClass(text[after]) !== 'hira') return edges
  const stemKanji = [...seed.text].reverse().find(isKanji) ?? ''
  const prior = seed.known || VERB_KANJI.has(stemKanji)
  const stemGloss = seed.gloss ?? (seed.text.length === 1 ? VERB_KANJI.get(stemKanji) : undefined)

  for (let ok = 0; ok <= 3; ok += 1) {
    const okuri = text.slice(after, after + ok)
    if (okuri.length < ok) break
    if (!okuriAllowed(okuri)) continue
    // 两个以上汉字 + し/さ/す/でき：多半是「名词 + する」，交给する去拆。
    if (!seed.known && runLength >= 2 && /^[しさすで]/.test(okuri || text.slice(after, after + 1))) continue

    const stemText = seed.text + okuri
    const glossFor = okuri === '' || stemGloss === undefined ? stemGloss : stemGloss
    const parsed = parseAtoms(text, after + ok, {
      prevText: okuri || seed.text,
      prevIsAtom: false,
      first: true,
      stemKanji,
    })
    const shape = okuriTakesTail(okuri, stemKanji)
    if (parsed.pieces.length > 0 && shape) {
      const first = parsed.pieces[0]
      const particleLike = okuri.length === 1 && PARTICLE_OKURI.includes(okuri) && first.neg
      const shapeOk = shape === 'any' || first.key === 't:…吧'
      const bareOk =
        okuri !== '' ||
        !!seed.known ||
        BARE_STEM_KANJI.includes(stemKanji) ||
        (first.key !== undefined && BARE_OK_KEYS.has(first.key)) ||
        /^く/.test(first.text) ||
        first.text === 'ければ'
      if (!particleLike && shapeOk && bareOk) {
        let cost = baseCost + (runLength > 2 ? 0.2 * (runLength - 2) : 0) + (runLength >= 2 && !seed.known ? 1.0 : 0)
        if (!prior) cost += okuri === 'っ' && (first.text === 'て' || first.text === 'た') ? 1.0 : 0.5
        edges.push({ end: parsed.end, cost, item: makeTail(stemText, glossFor, seed.key, parsed.pieces, seed.extra) })
      }
    }

    if (ok >= 1) {
      const form = dictForm(okuri, stemKanji)
      if (form) {
        const token: LensToken = {
          text: stemText,
          kind: 'kanji',
          ...(glossFor ? { gloss: glossFor } : {}),
          ...(seed.key ? { key: seed.key } : {}),
          ...seed.extra,
        }
        const cost = baseCost + 0.1 + (runLength >= 2 && !seed.known ? 1.0 : 0) + (prior ? 0 : 0.3)
        edges.push({ end: after + ok, cost, item: { token, meta: form === 'adverb' ? {} : { plain: true } } })
      } else if (ok <= 2 && (I_ROW + E_ROW).includes(okuri[okuri.length - 1]) && runLength === 1) {
        // 連用形名词 / 命令形：終わり、行け。
        const token: LensToken = {
          text: stemText,
          kind: 'kanji',
          ...(glossFor ? { gloss: glossFor } : {}),
          ...(seed.key ? { key: seed.key } : {}),
          ...seed.extra,
        }
        edges.push({ end: after + ok, cost: baseCost + 1.6, item: { token, meta: { nominal: true } } })
      }
    }
  }
  return edges
}

/* ------------------------------------------------------------------ */
/* 名词 + する：誤解されちゃった / 確認したら / プレイしてみた          */
/* ------------------------------------------------------------------ */

type SuruForm = { form: string; gloss: string; key: string; danger?: Danger; terminal?: boolean }

/** 长的在前。整个「名词＋する变形＋尾巴」是一个词块，绝不把双字汉字词劈开。 */
const SURU_FORMS: SuruForm[] = [
  { form: 'させられる', gloss: '被迫', key: 't:被迫', danger: 'causative', terminal: true },
  { form: 'させられ', gloss: '被迫', key: 't:被迫', danger: 'causative' },
  { form: 'される', gloss: '被…', key: 't:被…', danger: 'passive', terminal: true },
  { form: 'させる', gloss: '让…做', key: 't:让…做', danger: 'causative', terminal: true },
  { form: 'できる', gloss: '能', key: 'w:できる', terminal: true },
  { form: 'され', gloss: '被…', key: 't:被…', danger: 'passive' },
  { form: 'させ', gloss: '让…做', key: 't:让…做', danger: 'causative' },
  { form: 'でき', gloss: '能', key: 'w:できる' },
  { form: 'する', gloss: '做', key: 'w:する', terminal: true },
  { form: 'すれ', gloss: '做', key: 'w:する' },
  { form: 'しよ', gloss: '做', key: 'w:する' },
  { form: 'しろ', gloss: '去做！（命令）', key: 'w:する', terminal: true },
  { form: 'し', gloss: '做', key: 'w:する' },
]

type NounSeed = { text: string; gloss?: string; key?: string; extra?: Partial<LensToken> }

function suruEdge(text: string, end: number, noun: NounSeed, cost: number): Edge | null {
  for (const suru of SURU_FORMS) {
    if (!text.startsWith(suru.form, end)) continue
    const after = end + suru.form.length
    const parsed = parseAtoms(text, after, { prevText: suru.form, prevIsAtom: false, first: true })
    const nextClass = charClass(text[parsed.end])
    const closes = suru.terminal || nextClass === 'punct' || nextClass === 'end'
    if (parsed.pieces.length === 0 && !closes) continue
    // 「する／できる」原形后面还粘着假名，多半认错了（例：千円しか、するな）。
    if (parsed.pieces.length === 0 && suru.terminal && nextClass === 'hira' && edgeFreeHiragana(text, parsed.end)) continue
    const head: LensPiece = {
      text: suru.form,
      gloss: suru.gloss,
      key: suru.key,
      ...(suru.danger ? { danger: suru.danger } : {}),
    }
    return { end: parsed.end, cost, item: makeTail(noun.text, noun.gloss, noun.key, [head, ...parsed.pieces], noun.extra) }
  }
  return null
}

/** pos 处的假名既不是胶水也不是已知假名词的开头。 */
function edgeFreeHiragana(text: string, pos: number): boolean {
  return !(LEX_INDEX.get(text[pos]) ?? []).some((hit) => (hit.src === 'glue' || hit.src === 'kana') && text.startsWith(hit.form, pos))
}

function kanjiCount(text: string): number {
  return [...text].filter(isKanji).length
}

/* ------------------------------------------------------------------ */
/* 片假名                                                              */
/* ------------------------------------------------------------------ */

function guessKataTag(word: string): KataTag {
  const half = word.length / 2
  if (word.length >= 4 && word.length % 2 === 0 && word.slice(0, half) === word.slice(half)) return '拟声词'
  if (/[ッン]$/.test(word) && word.length <= 4 && /ー|ッ/.test(word)) return '拟声词'
  return '外来语'
}

function kataToken(word: string): LensToken {
  const entry = KATA_BY_WORD.get(word)
  const romaji = toRomaji(word.replace(/[ぁ-ん]+$/, ''))
  if (entry) {
    return {
      text: word,
      kind: 'kata',
      key: `k:${word}`,
      gloss: entry.gloss,
      kata: { romaji, tag: entry.tag, ...(entry.wasei ? { wasei: true } : {}) },
    }
  }
  return { text: word, kind: 'kata', key: `k:${word}`, gloss: '读出来，猜英文', kata: { romaji, tag: guessKataTag(word) } }
}

/* ------------------------------------------------------------------ */
/* 候选边                                                              */
/* ------------------------------------------------------------------ */

function lexEdges(text: string, i: number, hit: LexHit): Edge[] {
  const end = i + hit.form.length
  switch (hit.src) {
    case 'glue': {
      const { entry, form } = hit
      if (entry.finalOnly && !isFinalBoundary(text, end)) return []
      const token: LensToken = {
        text: form,
        kind: 'glue',
        key: entry.key,
        gloss: entry.gloss,
        ...(entry.neg ? { neg: true } : {}),
        ...(entry.danger ? { danger: entry.danger } : {}),
      }
      const meta: Meta = entry.key === 'g:だった' ? { plain: true } : {}
      // 句尾语气词已经验过「后面确实是句尾」，比其他单字胶水可靠。
      const cost = form.length > 1 ? 1 - 0.02 * form.length : entry.finalOnly ? 0.9 : 1.2
      return [{ end, cost, item: { token, meta } }]
    }
    case 'kana': {
      const { entry, form } = hit
      const base: LensToken = {
        text: form,
        kind: 'kana',
        key: entry.key,
        gloss: entry.gloss,
        ...(entry.neg ? { neg: true } : {}),
        ...(entry.danger ? { danger: entry.danger } : {}),
      }
      const edges: Edge[] = []
      const cost = 1 - 0.03 * form.length
      const inflects = entry.type === 'v' || entry.type === 'a'
      if (!inflects) {
        if (form.length === 1) return []
        const meta: Meta = entry.type === 'n' ? { nominal: true } : entry.neg && form === 'ない' ? { plain: true } : {}
        return [{ end, cost, item: { token: base, meta } }]
      }
      if (form === entry.forms[0]) {
        edges.push({ end, cost, item: { token: base, meta: { plain: true } } })
        return edges
      }
      const parsed = parseAtoms(text, end, { prevText: form, prevIsAtom: false, first: true })
      if (parsed.pieces.length > 0) {
        const tail = makeTail(form, entry.gloss, entry.key, parsed.pieces, entry.danger ? { danger: entry.danger } : undefined)
        edges.push({ end: parsed.end, cost: 1, item: tail })
      }
      const terminal = form.length >= 2 && (I_ROW + E_ROW).includes(form[form.length - 1])
      if (terminal) edges.push({ end, cost: cost + 0.15, item: { token: base, meta: { chain: true } } })
      return edges
    }
    case 'kanji': {
      const { entry, form } = hit
      const token: LensToken = {
        text: form,
        kind: 'kanji',
        ...(entry.gloss ? { gloss: entry.gloss, key: entry.key } : {}),
      }
      if (entry.type === 'v') {
        return stemEdges(text, i, { text: form, gloss: entry.gloss, key: entry.key, known: true }, 1, 0.9)
      }
      if (entry.type === 'adv') return [{ end, cost: 0.1, item: { token, meta: {} } }]
      if (entry.type === 'p') return [{ end, cost: 0.4, item: { token, meta: { nominal: true, pronoun: true } } }]
      if (entry.type === 'a') return [{ end, cost: 0.8, item: { token, meta: { plain: true } } }]
      const nounEdges: Edge[] = [{ end, cost: 0.8 - 0.02 * form.length, item: { token, meta: { nominal: true } } }]
      if (kanjiCount(form) >= 2) {
        const suru = suruEdge(text, end, { text: form, gloss: entry.gloss, key: entry.gloss ? entry.key : undefined }, 0.6)
        if (suru) nounEdges.push(suru)
      }
      return nounEdges
    }
    case 'ff': {
      const { entry, form } = hit
      const extra: Partial<LensToken> = { falseFriend: { not: entry.not, is: entry.is }, danger: 'falsefriend' }
      if (entry.verb && form !== entry.forms[0]) {
        // 走っ / 走り …… 活用词干。
        const parsed = parseAtoms(text, end, { prevText: form, prevIsAtom: false, first: true })
        if (parsed.pieces.length === 0) return []
        return [{ end: parsed.end, cost: 0.6, item: makeTail(form, entry.is, entry.key, parsed.pieces, extra) }]
      }
      const token: LensToken = { text: form, kind: 'kanji', key: entry.key, gloss: entry.is, ...extra }
      const friendEdges: Edge[] = [{ end, cost: 0.5, item: { token, meta: entry.verb ? { plain: true } : { nominal: true } } }]
      if (!entry.verb && kanjiCount(form) >= 2) {
        const suru = suruEdge(text, end, { text: form, gloss: entry.is, key: entry.key, extra }, 0.4)
        if (suru) friendEdges.push(suru)
      }
      return friendEdges
    }
    case 'kata': {
      const token = kataToken(hit.form)
      const kataEdges: Edge[] = [{ end, cost: 0.8, item: { token, meta: { nominal: true } } }]
      const suru = suruEdge(text, end, { text: hit.form, gloss: token.gloss, key: token.key, extra: { kata: token.kata } }, 0.75)
      if (suru) kataEdges.push(suru)
      return kataEdges
    }
  }
}

function edgesAt(text: string, i: number): Edge[] {
  const ch = text[i]
  const cls = charClass(ch)
  const edges: Edge[] = []

  if (cls === 'space') return [{ end: i + 1, cost: 0, item: null }]
  if (cls === 'punct' || (ch === 'ー' && charClass(text[i - 1]) === 'hira')) {
    return [{ end: i + 1, cost: 0, item: { token: { text: ch, kind: 'punct' }, meta: {} } }]
  }
  if (cls === 'latin') {
    let end = i
    while (end < text.length && charClass(text[end]) === 'latin') end += 1
    return [{ end, cost: 1, item: { token: { text: text.slice(i, end), kind: 'latin' }, meta: { nominal: true } } }]
  }

  for (const hit of LEX_INDEX.get(ch) ?? []) {
    if (text.startsWith(hit.form, i)) edges.push(...lexEdges(text, i, hit))
  }

  if (cls === 'kanji') {
    let runEnd = i
    while (runEnd < text.length && isKanji(text[runEnd])) runEnd += 1
    const runLength = runEnd - i
    for (let len = 1; len <= runLength; len += 1) {
      const word = text.slice(i, i + len)
      const cost = 1 + (len > 2 ? 0.2 * (len - 2) : 0)
      edges.push({ end: i + len, cost, item: { token: { text: word, kind: 'kanji' }, meta: { nominal: true } } })
      if (len >= 2) {
        const suru = suruEdge(text, i + len, { text: word }, cost - 0.15)
        if (suru) edges.push(suru)
      }
    }
    edges.push(...stemEdges(text, i, { text: text.slice(i, runEnd) }, runLength, 1))
  } else if (cls === 'kata') {
    let end = i
    while (end < text.length && isKatakana(text[end])) end += 1
    const word = text.slice(i, end)
    if (!KATA_BY_WORD.has(word)) {
      const token = kataToken(word)
      edges.push({ end, cost: 2.5, item: { token, meta: { nominal: true } } })
      const suru = suruEdge(text, end, { text: word, gloss: token.gloss, key: token.key, extra: { kata: token.kata } }, 2.4)
      if (suru) edges.push(suru)
    }
  } else if (cls === 'hira') {
    for (let len = 1; len <= 8 && isHiragana(text[i + len - 1] ?? ''); len += 1) {
      const token: LensToken = { text: text.slice(i, i + len), kind: 'kana' }
      edges.push({ end: i + len, cost: 2 + 0.6 * len, item: { token, meta: { unknown: true } } })
    }
  }

  if (edges.length === 0) edges.push({ end: i + 1, cost: 3, item: { token: { text: ch, kind: 'punct' }, meta: {} } })
  return edges
}

const SRC_PRIORITY: LexHit['src'][] = ['ff', 'glue', 'kana', 'kanji', 'kata']

/** 预解析语料用：整词精确查词库，返回和本地引擎同款的 token。 */
export function lookupWord(form: string): Annotated | null {
  const hits = (LEX_INDEX.get(form[0]) ?? []).filter((hit) => hit.form === form)
  for (const src of SRC_PRIORITY) {
    for (const hit of hits) {
      if (hit.src !== src) continue
      const edge = lexEdges(form, 0, hit).find((candidate) => candidate.end === form.length && candidate.item)
      if (edge?.item) return edge.item
    }
  }
  return null
}

/** 预解析语料用：给尾巴的词干找大白话和 Known Map 键。 */
export function lookupStem(stem: string): {
  gloss?: string
  key?: string
  falseFriend?: { not: string; is: string }
  kata?: LensToken['kata']
} {
  if ([...stem].every(isKatakana)) {
    const token = kataToken(stem)
    return { gloss: token.gloss, key: token.key, kata: token.kata }
  }
  for (const entry of FALSE_FRIENDS) {
    if (entry.forms.includes(stem)) return { gloss: entry.is, key: entry.key, falseFriend: { not: entry.not, is: entry.is } }
  }
  for (const entry of KANA_WORDS) {
    if ((entry.type === 'v' || entry.type === 'a') && entry.forms.includes(stem)) return { gloss: entry.gloss, key: entry.key }
  }
  let best: KanjiWordEntry | undefined
  let bestLength = 0
  for (const entry of KANJI_WORDS) {
    if (entry.type !== 'v') continue
    for (const form of entry.forms) {
      if (stem.startsWith(form) && form.length > bestLength) {
        best = entry
        bestLength = form.length
      }
    }
  }
  if (best) return { gloss: best.gloss, key: best.key }
  const kanji = [...stem].filter(isKanji)
  if (kanji.length === 1 && isKanji(stem[0])) {
    const gloss = VERB_KANJI.get(kanji[0])
    if (gloss) return { gloss }
  }
  return {}
}

/** 预解析语料用：名词后面「する」的变形（し / され / させ / でき …）。 */
export function lookupSuru(form: string): LensPiece | null {
  const suru = SURU_FORMS.find((candidate) => candidate.form === form)
  return suru ? { text: form, gloss: suru.gloss, key: suru.key, ...(suru.danger ? { danger: suru.danger } : {}) } : null
}

/** 预解析语料用：尾巴里的一片，先查拆片规则（て 后面优先用缩约规则），再退到胶水 / 假名词。 */
export function lookupPiece(form: string, prevText?: string): LensPiece | null {
  const afterTe = !!prevText && TE_END.test(prevText)
  const atom = (afterTe ? TE_ATOM_BY_FORM.get(form) : undefined) ?? ATOM_BY_FORM.get(form)
  // て 专用的规则（る＝いる 的缩约等）离开 て 就不成立。
  if (atom && (atom.after !== 'te' || afterTe)) return pieceFromAtom(atom, form)
  const suru = lookupSuru(form)
  if (suru) return suru
  const word = lookupWord(form)?.token
  if (word?.gloss) {
    return { text: form, gloss: word.gloss, ...(word.key ? { key: word.key } : {}), ...(word.neg ? { neg: true } : {}) }
  }
  return null
}

/** 全句最小代价切分。 */
function tokenize(text: string): Annotated[] {
  const n = text.length
  const best = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY)
  const back = new Array<{ from: number; item: Annotated | null } | null>(n + 1).fill(null)
  best[0] = 0
  for (let i = 0; i < n; i += 1) {
    if (!Number.isFinite(best[i])) continue
    for (const edge of edgesAt(text, i)) {
      const total = best[i] + edge.cost
      if (total < best[edge.end]) {
        best[edge.end] = total
        back[edge.end] = { from: i, item: edge.item }
      }
    }
  }
  const items: Annotated[] = []
  for (let at = n; at > 0; ) {
    const step = back[at]
    if (!step) break
    if (step.item) items.push(step.item)
    at = step.from
  }
  items.reverse()

  // 相邻的未知假名并成一块。
  const merged: Annotated[] = []
  for (const item of items) {
    const prev = merged[merged.length - 1]
    if (prev?.meta.unknown && item.meta.unknown) prev.token.text += item.token.text
    else merged.push(item)
  }
  for (const item of merged) {
    if (item.meta.unknown) item.token.gloss = '词库没收，结合上下文猜'
  }
  return merged
}

/* ------------------------------------------------------------------ */
/* 结构标注                                                            */
/* ------------------------------------------------------------------ */

const FINAL_SKIP_KEYS = new Set([
  'g:か', 'g:な', 'g:の', 'g:ね', 'g:よ', 'g:わ', 'g:ぞ', 'g:ぜ', 'g:さ', 'g:っけ', 'g:かな', 'c:んだ', 'c:だろ', 'g:だろう',
  'g:でしょう', 'c:もん', 'g:けど', 'g:から', 'g:し', 'c:じゃん', 'g:って', 'g:のに', 'g:ので',
])
const COPULA_KEYS = new Set(['g:だ', 'g:です', 'g:だった', 'g:じゃない'])
const CLAUSE_BREAK_KEYS = new Set(['g:は', 'g:けど', 'g:ので', 'g:のに', 'g:し', 'w:でも', 'w:しかし', 'w:だから', 'w:そして', 'w:それで'])
const NON_SUBJECT_FOLLOW = new Set(['g:を', 'g:に', 'g:の', 'g:と', 'g:から', 'g:へ', 'g:で', 'g:より'])
/** 只有这些收尾才大胆补「我」：了 / 想 / 没 / 不 / 客气尾。 */
const SELF_END_KEYS = new Set(['g:た', 't:たい', 't:なかった', 'g:ない', 'g:ます', 't:ません'])

export type StructureHints = { modifiers?: LensModifier[]; ghost?: string | null }

/** 给一串 token 标上句尾 / を / 定语块 / 省略主语。预解析语料也走这里（定语和主语用人工标注）。 */
export function buildSentence(text: string, items: Annotated[], hints: StructureHints = {}): LensSentence {
  const tokens = items.map((item) => item.token)
  const metas = items.map((item) => item.meta)
  const count = tokens.length

  // 句尾谓语
  let finalIndex: number | undefined
  let cursor = count - 1
  while (cursor >= 0) {
    const token = tokens[cursor]
    if (token.kind === 'punct' || (token.key && FINAL_SKIP_KEYS.has(token.key) && token.kind !== 'tail')) cursor -= 1
    else break
  }
  if (cursor >= 0) {
    tokens[cursor].final = true
    finalIndex = cursor
    if (tokens[cursor].key && COPULA_KEYS.has(tokens[cursor].key as string)) {
      let prev = cursor - 1
      while (prev >= 0 && tokens[prev].kind === 'punct') prev -= 1
      if (prev >= 0) {
        tokens[prev].final = true
        if (tokens[prev].kind === 'tail') finalIndex = prev
      }
    }
  }

  // 定语块
  let modifiers: LensModifier[]
  if (hints.modifiers) {
    modifiers = hints.modifiers
  } else {
    modifiers = []
    let lastEnd = -1
    for (let i = 0; i < count - 1; i += 1) {
      if (!metas[i].plain || !metas[i + 1].nominal) continue
      let start = i
      while (start - 1 > lastEnd) {
        const prev = tokens[start - 1]
        const prevMeta = metas[start - 1]
        if (prev.kind === 'punct' || prevMeta.chain || (prev.key && CLAUSE_BREAK_KEYS.has(prev.key))) break
        start -= 1
      }
      if (i - start + 1 >= 2) {
        modifiers.push({ start, end: i })
        lastEnd = i
      }
    }
  }
  const inModifier = (index: number) => modifiers.some((mod) => index >= mod.start && index <= mod.end)

  // を
  let objectIndex = tokens.findIndex((token, index) => token.key === 'g:を' && !inModifier(index))
  if (objectIndex < 0) objectIndex = tokens.findIndex((token) => token.key === 'g:を')

  // 省略主语
  let ghost: string | undefined
  if (hints.ghost !== undefined) {
    ghost = hints.ghost ?? undefined
  } else if (finalIndex !== undefined && count >= 3) {
    const final = tokens[finalIndex]
    const hasSubject = tokens.some((token, index) => {
      if (inModifier(index)) return false
      if (token.key === 'g:は' || token.key === 'g:が' || token.key === 'g:も') return true
      if (!metas[index].pronoun) return false
      const next = tokens[index + 1]
      return !(next?.key && NON_SUBJECT_FOLLOW.has(next.key))
    })
    const lastPiece = final.pieces?.[final.pieces.length - 1]
    const verbal = final.kind === 'tail' && !!lastPiece?.key && SELF_END_KEYS.has(lastPiece.key)
    if (!hasSubject && verbal) {
      const asking = tokens.slice(finalIndex + 1).some((token) => token.key === 'g:か' || /[？?]/.test(token.text))
      ghost = asking ? '你' : '我'
    }
  }

  return {
    text,
    tokens,
    modifiers,
    ...(ghost ? { ghost } : {}),
    ...(objectIndex >= 0 ? { objectIndex } : {}),
    ...(finalIndex !== undefined ? { finalIndex } : {}),
  }
}

/* ------------------------------------------------------------------ */
/* 对外入口：分句 + Hash 缓存                                           */
/* ------------------------------------------------------------------ */

export function splitSentences(text: string): string[] {
  const out: string[] = []
  let buffer = ''
  const chars = [...text.replace(/\r/g, '')]
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i]
    if (ch === '\n') {
      if (buffer.trim()) out.push(buffer.trim())
      buffer = ''
      continue
    }
    buffer += ch
    if ('。！？!?'.includes(ch)) {
      while (i + 1 < chars.length && '。！？!?」』）)…'.includes(chars[i + 1])) {
        i += 1
        buffer += chars[i]
      }
      out.push(buffer.trim())
      buffer = ''
    }
  }
  if (buffer.trim()) out.push(buffer.trim())
  return out
}

/** FNV-1a 32 位，够做缓存键。 */
export function hashText(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

const MAX_INPUT = 4000
const CACHE_LIMIT = 200
const cache = new Map<string, LensAnalysis>()

function remember(analysis: LensAnalysis) {
  cache.delete(analysis.hash)
  cache.set(analysis.hash, analysis)
  if (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
}

/** 预解析语料用：无词库命中的整词（片假名 / 英数 / 标点 / 汉字 / 假名）。 */
export function fallbackWord(form: string): Annotated {
  const classes = new Set([...form].map((ch) => charClass(ch)))
  if (classes.size === 1 && classes.has('kata')) return { token: kataToken(form), meta: { nominal: true } }
  if ([...classes].every((cls) => cls === 'latin')) return { token: { text: form, kind: 'latin' }, meta: { nominal: true } }
  if (classes.has('kanji')) return { token: { text: form, kind: 'kanji' }, meta: { nominal: true } }
  if (classes.has('hira') || classes.has('kata')) return { token: { text: form, kind: 'kana' }, meta: {} }
  return { token: { text: form, kind: 'punct' }, meta: {} }
}

export function analyzeSentence(text: string): LensSentence {
  return buildSentence(text, tokenize(text))
}

/** 本地引擎：同步、离线、同文本命中 Hash 缓存。 */
export function analyze(input: string): LensAnalysis {
  const text = input.slice(0, MAX_INPUT)
  const hash = hashText(text)
  const cached = cache.get(hash)
  if (cached && cached.text === text) return cached
  const analysis: LensAnalysis = {
    schema: LENS_SCHEMA_VERSION,
    hash,
    engine: 'local',
    text,
    sentences: splitSentences(text).map(analyzeSentence),
  }
  remember(analysis)
  return analysis
}

/* ------------------------------------------------------------------ */
/* 可插拔的 LLM 增强接口                                                */
/* ------------------------------------------------------------------ */

const REMOTE_CACHE_KEY = 'rawlens.remote.v1'
const REMOTE_CACHE_LIMIT = 40
const REMOTE_TIMEOUT_MS = 8000

/** 例：VITE_LENS_PARSE_ENDPOINT=/api/lens-parse。没配就永远不发请求。 */
export function remoteEndpoint(): string | null {
  const value: unknown = import.meta.env?.VITE_LENS_PARSE_ENDPOINT
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function readRemoteCache(): Record<string, LensAnalysis> {
  try {
    const raw = localStorage.getItem(REMOTE_CACHE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, LensAnalysis>) : {}
  } catch {
    return {}
  }
}

function writeRemoteCache(analysis: LensAnalysis) {
  try {
    const entries = Object.entries({ ...readRemoteCache(), [analysis.hash]: analysis }).slice(-REMOTE_CACHE_LIMIT)
    localStorage.setItem(REMOTE_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch {
    /* 存不下就算了，下次再问。 */
  }
}

/**
 * 请求 LLM 增强版解析。契约：
 *   POST {endpoint}  body: { text, schema }  →  LensAnalysis（engine: 'llm'）
 * 未配置 / 超时 / 非 2xx / 结构不合契约，一律返回 null，调用方继续用本地结果。
 */
export async function enhanceAnalysis(input: string, signal?: AbortSignal): Promise<LensAnalysis | null> {
  const endpoint = remoteEndpoint()
  if (!endpoint) return null
  const text = input.slice(0, MAX_INPUT)
  const hash = hashText(text)
  const cached = readRemoteCache()[hash]
  if (cached && cached.text === text && isLensAnalysis(cached)) return cached

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REMOTE_TIMEOUT_MS)
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort)
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, schema: LENS_SCHEMA_VERSION }),
      signal: controller.signal,
    })
    if (!response.ok) return null
    const payload: unknown = await response.json()
    const candidate = { ...(payload as object), hash, text, engine: 'llm', schema: LENS_SCHEMA_VERSION }
    if (!isLensAnalysis(candidate)) return null
    writeRemoteCache(candidate)
    return candidate
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

/* ------------------------------------------------------------------ */
/* 词库自查（开发期脚本用）                                             */
/* ------------------------------------------------------------------ */

/** 返回所有超过 15 字的解释，应当为空。 */
export function lexiconProblems(): string[] {
  const problems: string[] = []
  const check = (where: string, gloss: string | undefined) => {
    if (gloss && [...gloss].length > 15) problems.push(`${where}: ${gloss}`)
  }
  for (const entry of GLUE) check(entry.key, entry.gloss)
  for (const atom of TAIL_ATOMS) check(atom.forms[0], atom.gloss)
  for (const entry of KANA_WORDS) check(entry.key, entry.gloss)
  for (const entry of KANJI_WORDS) check(entry.key, entry.gloss)
  for (const entry of KATA_WORDS) check(entry.word, entry.gloss)
  for (const entry of FALSE_FRIENDS) check(entry.key, entry.is)
  return problems
}
