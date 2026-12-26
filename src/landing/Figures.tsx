import type { VenueId } from '@tape/core/ids'
import { shallow } from '@tanstack/react-store'
import { RECORDED_AT, useReading } from './market'
import { midOf } from './readings'
import { gapWords, kindOf, money, nameOf, venueState } from './words'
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
      <span data-extra={measure !== '' || undefined}>{from}</span>
      <span data-tone={state.tone}>
        <span className={styles.long}>{state.text}</span>
        <span className={styles.short}>{state.short}</span>
      </span>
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

export const PlainState = () => <State words={useGapWords().state} />

export function GapTag() {
  const { apart, measure } = useGapWords()
  return (
    <>
      <b className="num">{measure && apart}</b>
      <span>{measure}</span>
    </>
  )
}

/** The decimals each venue quotes BTC in. */
const DECIMALS: Readonly<Record<VenueId, number>> = { binance: 2, hyperliquid: 0, dydx: 0, orderly: 1 }

export function BestPrice({ side }: { readonly side: 'bid' | 'ask' }) {
  const { price, venue } = useReading((reading) => {
    const best = reading[side]
    return best
      ? { price: money(best.price, DECIMALS[best.venue]), venue: `on ${nameOf(best.venue)} ${kindOf(best.venue)}` }
      : { price: 'No live price', venue: '' }
  }, shallow)
  return (
    <div>
      <dt>{side === 'bid' ? 'Highest bid' : 'Lowest ask'}</dt>
      <dd data-side={side}>
        <span className="num">{price}</span>
        <small>{venue}</small>
      </dd>
    </div>
  )
}
