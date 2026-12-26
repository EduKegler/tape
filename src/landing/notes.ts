import type { BarWords } from './words'

/** What the machine says in text: the bar it names on the first screen, and the bar under the pointer further down. */
export interface Notes {
  readonly bar: BarWords | null
  readonly tip: BarWords | null
}
