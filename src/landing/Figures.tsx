import type { VenueId } from '@tape/core/ids'
import { shallow } from '@tanstack/react-store'
import { RECORDED_AT, useReading } from './market'
import { midOf } from './readings'
import { gapWords, money, venueState } from './words'
import type { Words } from './words'
import styles from './landing.module.css'

export function MidPrice({ venue }: { readonly venue: VenueId }) {
  const price = useReading(({ venues }) => {
    const { quote } = venues[venue]
    return quote ? money(midOf(quote), 2) : '—'
  })
  return <span className="num">{price}</span>
}

export function VenueState({ venue }: { readonly venue: VenueId }) {
  const { text, short, tone } = useReading(({ venues }) => venueState(venues[venue], RECORDED_AT), shallow)
  return (
    <span className={styles.state} data-tone={tone}>
      <span className={styles.long}>{text}</span>
      <span className={styles.short} aria-hidden>
        {short}
      </span>
    </span>
  )
}

const State = ({ words }: { readonly words: Words }) => <span data-tone={words.tone}>{words.text}</span>

const sameGap = (left: ReturnType<typeof gapWords>, right: ReturnType<typeof gapWords>) =>
  left.apart === right.apart && left.from === right.from && left.state.text === right.state.text

const useGapWords = () => useReading((reading) => gapWords(reading, RECORDED_AT), sameGap)

export function GapNow() {
  const { apart, measure, from, state } = useGapWords()
  return (
    <div className={styles.gapNow}>
      <strong className="num">{apart}</strong>
      <span>{measure}</span>
      <span>{from}</span>
      <State words={state} />
    </div>
  )
}

export function GapHeading() {
  return <h2>{useGapWords().apart}.</h2>
}

export function GapLine() {
  const { measure, from, state } = useGapWords()
  return (
    <span className={styles.when}>
      {measure && `${measure}. `}
      {from} <State words={state} />
    </span>
  )
}
