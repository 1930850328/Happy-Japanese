import { L01, L02, L03 } from './lessons/l01-03'
import { L04, L05, L06 } from './lessons/l04-06'
import { L07, L08, L09 } from './lessons/l07-09'
import { L10, L11, L12 } from './lessons/l10-12'
import { L13, L14, L15 } from './lessons/l13-15'
import type { LessonContent } from './types'

export * from './types'
export * from './kana'
export * from './syllabus'
export * from './parse'
export { LEXICON } from './lexicon'

/** 前 15 课的完整正文。 */
export const LESSONS: LessonContent[] = [L01, L02, L03, L04, L05, L06, L07, L08, L09, L10, L11, L12, L13, L14, L15]

export function lessonContent(n: number): LessonContent | undefined {
  return LESSONS.find((lesson) => lesson.n === n)
}
