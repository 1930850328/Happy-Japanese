import { createContext } from 'react'

import type { WrongText } from '../../ui/phase.ts'

/** 答错后底栏里说什么，由外层按「这题到底会不会重考」给出。 */
export const WrongNote = createContext<WrongText>({ title: '', note: '' })
