import { VENUE_IDS } from '@tape/core/ids'
import type { VenueId } from '@tape/core/ids'
import { VENUES } from '#/site'
import { sendsOrders } from '#/trade/config'
import type { Reading, VenueReading } from './readings'

export const nameOf = (venue: VenueId): string => VENUES[venue].label

function listed(names: readonly string[]): string {
  return names.length > 2 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(' and ')
}

export const TRADES_ON = listed(VENUE_IDS.filter(sendsOrders).map(nameOf))

export const kindOf = (venue: VenueId): string => (venue === 'binance' ? 'spot' : 'perps')

export const money = (value: number, decimals = 0): string =>
  value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Built by hand, so the server and every browser write the same text. */
export function utcMinute(ms: number): string {
  const date = new Date(ms)
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}, ${date.toISOString().slice(11, 16)} UTC`
}

const utcSecond = (ms: number): string => `${new Date(ms).toISOString().slice(11, 19)} UTC`

type Tone = 'live' | 'warn'

export interface Words {
  readonly text: string
  readonly tone: Tone
}

/** `short` fits under a price on a phone, where a live price needs no label. */
export function venueState(reading: VenueReading, recordedAt: number): Words & { readonly short: string } {
  switch (reading.state) {
    case 'live':
      return { text: 'Live', short: '', tone: 'live' }
    case 'recorded':
      return { text: `Recorded ${utcMinute(recordedAt)}`, short: 'Recorded', tone: 'warn' }
    case 'stale':
      return { text: `Last update ${utcSecond(reading.quote.at)}`, short: 'Old', tone: 'warn' }
    case 'missing':
      return { text: 'No live price', short: 'Not live', tone: 'warn' }
  }
}

const compactUsd = (usd: number): string =>
  usd >= 1e6 ? `$${(usd / 1e6).toFixed(1)}m` : usd >= 1e3 ? `$${Math.round(usd / 1e3)}k` : `$${Math.round(usd)}`

export interface BarWords {
  readonly money: string
  readonly where: string
  /** Says when the bar was read, for one that is not live. */
  readonly when: string
}

interface BarFacts {
  readonly venue: VenueId
  readonly price: number
  readonly usd: number
  readonly isBid: boolean
  readonly reading: VenueReading
  readonly recordedAt: number
}

export function barWords({ venue, price, usd, isBid, reading, recordedAt }: BarFacts): BarWords {
  return {
    money: compactUsd(usd),
    where: `${isBid ? 'bid' : 'offered'} at ${money(price)} on ${nameOf(venue)}`,
    when: venueState(reading, recordedAt).short,
  }
}

interface PictureWords {
  readonly apart: string
  readonly note: string
  readonly taken: string
}

/** What a saved picture says: it travels without the page, so it carries its date and what the figure measures. */
export function pictureWords(reading: Reading, recordedAt: number, now: number): PictureWords {
  const { apart, measure, from } = gapWords(reading, recordedAt)
  return {
    apart,
    note: measure ? `${measure}. ${from}` : from,
    taken: reading.source === 'live' ? `Captured ${utcMinute(now)}` : `Recorded ${utcMinute(recordedAt)}`,
  }
}

/** `short` is for a phone's first screen. The gap section further down names who is missing. */
interface GapState extends Words {
  readonly short: string
}

interface GapWords {
  readonly apart: string
  /** What the big figure measures, empty when there is no figure. */
  readonly measure: string
  readonly from: string
  readonly state: GapState
}

export function gapWords({ source, gap, live }: Reading, recordedAt: number): GapWords {
  const recorded = source === 'recorded'
  if (!gap) {
    const [first, second] = live
    return {
      apart: first ? 'No gap available' : 'No live price',
      measure: '',
      from: !first
        ? 'Reconnecting to the venues.'
        : second
          ? 'Waiting for prices read at the same time.'
          : `Only ${nameOf(first)} is live.`,
      state: { text: '', short: '', tone: 'warn' },
    }
  }
  const missing = recorded ? [] : VENUE_IDS.filter((venue) => !live.includes(venue))
  const isClose = gap.amount < 1
  const count = recorded ? VENUE_IDS.length : live.length
  return {
    apart: isClose ? 'Under $1 apart' : `$${money(gap.amount)} apart`,
    measure: 'BTC mid prices',
    from: isClose
      ? `${count} ${recorded ? '' : 'live '}venues.`
      : `${nameOf(gap.highest)} highest, ${nameOf(gap.lowest)} lowest.`,
    state: recorded
      ? { text: `Recorded ${utcMinute(recordedAt)}`, short: `Recorded ${utcMinute(recordedAt)}`, tone: 'warn' }
      : missing.length > 0
        ? {
            text: `${live.length} of ${VENUE_IDS.length} venues live. Missing ${listed(missing.map(nameOf))}.`,
            short: `${live.length} of ${VENUE_IDS.length} venues live.`,
            tone: 'warn',
          }
        : { text: 'Live now', short: 'Live now', tone: 'live' },
  }
}
