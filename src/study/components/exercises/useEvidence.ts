import { useState } from 'react'

import { judgeEvidence, type EvidenceFields } from '../../engine/index.ts'

/** 点证据的选择与判定；题目和阅读器共用。 */
export function useEvidence(exercise: EvidenceFields, onJudge: (correct: boolean) => void) {
  const [selected, setSelected] = useState<readonly number[]>([])
  const [result, setResult] = useState<boolean | null>(null)
  const needed = exercise.targetSegmentIndexes.filter((index) => exercise.segments[index].clickable).length
  return {
    selected,
    result,
    needed,
    toggle: (index: number) => {
      if (result !== null) return
      // 只需要点一处时，再点别处就是改主意，不用先取消。
      setSelected(selected.includes(index) ? selected.filter((item) => item !== index) : needed === 1 ? [index] : [...selected, index])
    },
    confirm: () => {
      if (result !== null || selected.length === 0) return
      const correct = judgeEvidence(exercise, selected)
      setResult(correct)
      onJudge(correct)
    },
  }
}
