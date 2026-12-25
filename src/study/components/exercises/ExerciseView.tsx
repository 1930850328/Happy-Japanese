import { use, useState } from 'react'

import type { Exercise, SessionPlan } from '../../engine/index.ts'
import type { AnswerInput } from '../../hooks/useStudyStore.ts'
import { useFeelPrefs } from '../../ui/feel.ts'
import { LiftContext } from '../../ui/lift.ts'
import { wrongNote } from '../../ui/phase.ts'
import { AUTO_NEXT_MS, AutoNextContext } from './autoNext.ts'
import { KanaChoice } from './KanaChoice.tsx'
import { KanaConfusableDuel } from './KanaConfusableDuel.tsx'
import { KanaFontHunt } from './KanaFontHunt.tsx'
import { KanaIntro } from './KanaIntro.tsx'
import { KanaMiniRead } from './KanaMiniRead.tsx'
import { KanaRomajiInput } from './KanaRomajiInput.tsx'
import { KanaWordFill } from './KanaWordFill.tsx'
import { KanaWordRead } from './KanaWordRead.tsx'
import { KanaWordSprint } from './KanaWordSprint.tsx'
import { ReadingGuided } from './ReadingGuided.tsx'
import { ReadingSpotCheck } from './ReadingSpotCheck.tsx'
import { SkeletonContrast } from './SkeletonContrast.tsx'
import { SkeletonEvidence } from './SkeletonEvidence.tsx'
import { SkeletonTrapJudge } from './SkeletonTrapJudge.tsx'
import { VocabFalseFriendTrap } from './VocabFalseFriendTrap.tsx'
import { VocabHiraganaRecall } from './VocabHiraganaRecall.tsx'
import { VocabKatakanaDecode } from './VocabKatakanaDecode.tsx'
import { WrongNote } from './wrongNote.ts'

interface ViewProps {
  exercise: Exercise
  onAnswer: (answer: AnswerInput) => void
  onNext: () => void
}

/** 看得清自己选了什么，又不打断节奏。 */
const EXAM_PAUSE_MS = 240

/** 考试答完不揭晓，自动进下一题；平时由各题型自己给出讲解和「继续」，答对的字和词停一下也自动翻。 */
export function ExerciseView({ plan, exercise, onAnswer, onNext, onAutoNext }: ViewProps & { plan: SessionPlan; onAutoNext: () => void }) {
  const lift = use(LiftContext)
  const autoNext = useFeelPrefs((prefs) => prefs.autoNext)
  const [answered, setAnswered] = useState(false)
  const [held, setHeld] = useState(false)
  const isExam = exercise.phase === 'exam'
  const answer = (input: AnswerInput) => {
    lift?.capture()
    setAnswered(true)
    onAnswer(input)
    if (isExam) window.setTimeout(onNext, EXAM_PAUSE_MS)
  }
  const auto = {
    delay: autoNext && !isExam && !held ? (AUTO_NEXT_MS[exercise.kind] ?? null) : null,
    go: onAutoNext,
    // 作答前听发音不算「想多看一会儿」。
    hold: () => { if (answered) setHeld(true) },
  }
  return (
    <WrongNote value={wrongNote(plan, exercise)}>
      <AutoNextContext value={auto}><KindView exercise={exercise} onAnswer={answer} onNext={onNext} /></AutoNextContext>
    </WrongNote>
  )
}

/** 题型 → 组件。引擎新增题型而这里没接上时，类型检查会直接报错。 */
function KindView({ exercise, ...rest }: ViewProps) {
  switch (exercise.kind) {
    case 'kana_intro': return <KanaIntro exercise={exercise} {...rest} />
    case 'kana_choice': return <KanaChoice exercise={exercise} {...rest} />
    case 'kana_font_hunt': return <KanaFontHunt exercise={exercise} {...rest} />
    case 'kana_confusable_duel': return <KanaConfusableDuel exercise={exercise} {...rest} />
    case 'kana_word_fill': return <KanaWordFill exercise={exercise} {...rest} />
    case 'kana_romaji_input': return <KanaRomajiInput exercise={exercise} {...rest} />
    case 'kana_word_sprint': return <KanaWordSprint exercise={exercise} {...rest} />
    case 'kana_word_read': return <KanaWordRead exercise={exercise} {...rest} />
    case 'kana_mini_read': return <KanaMiniRead exercise={exercise} {...rest} />
    case 'skeleton_contrast': return <SkeletonContrast exercise={exercise} {...rest} />
    case 'skeleton_evidence': return <SkeletonEvidence exercise={exercise} {...rest} />
    case 'skeleton_trap_judge': return <SkeletonTrapJudge exercise={exercise} {...rest} />
    case 'vocab_hiragana_recall': return <VocabHiraganaRecall exercise={exercise} {...rest} />
    case 'vocab_katakana_decode': return <VocabKatakanaDecode exercise={exercise} {...rest} />
    case 'vocab_false_friend_trap': return <VocabFalseFriendTrap exercise={exercise} {...rest} />
    case 'reading_guided': return <ReadingGuided exercise={exercise} {...rest} />
    case 'reading_spot_check': return <ReadingSpotCheck exercise={exercise} {...rest} />
    default: {
      const missing: never = exercise
      return missing
    }
  }
}
