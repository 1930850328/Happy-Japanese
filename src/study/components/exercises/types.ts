import type { AnswerInput } from '../../hooks/useStudyStore.ts'

export interface ExerciseProps<T> {
  exercise: T
  /** 只会记一次分。 */
  onAnswer: (answer: AnswerInput) => void
  onNext: () => void
}
