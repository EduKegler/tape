import { VENUE_IDS } from '@tape/core/ids'
import type { VenueId } from '@tape/core/ids'
import { fromKeys } from '@tape/core/record'
import { latestMoment } from './same-moment'
import type { Quote } from './same-moment'

const FRESH_MS = 5_000
const GIVE_UP_MS = 6_000

export type VenueReading =
  | { readonly state: 'recorded' | 'live' | 'stale'; readonly quote: Quote }
  | { readonly state: 'missing'; readonly quote: null }

interface Best {
  readonly venue: VenueId
  readonly price: number
}

interface Gap {
  readonly amount: number
  readonly highest: VenueId
  readonly lowest: VenueId
}

export interface Reading {
  readonly source: 'recorded' | 'live'
  /** When the compared quotes were read, null while there is nothing to compare. */
  readonly at: number | null
  readonly venues: Readonly<Record<VenueId, VenueReading>>
  readonly live: readonly VenueId[]
  readonly gap: Gap | null
  readonly bid: Best | null
  readonly ask: Best | null
}

export const midOf = (quote: Quote): number => (quote.bid + quote.ask) / 2

type Quoted = readonly [venue: VenueId, quote: Quote]

function highest(quoted: readonly Quoted[], price: (quote: Quote) => number): Best | null {
  const best = quoted.toSorted(([, left], [, right]) => price(right) - price(left))[0]
  return best ? { venue: best[0], price: price(best[1]) } : null
}

function lowest(quoted: readonly Quoted[], price: (quote: Quote) => number): Best | null {
  const best = highest(quoted, (quote) => -price(quote))
  return best && { venue: best.venue, price: -best.price }
}

function figures(quoted: readonly Quoted[]): Pick<Reading, 'gap' | 'bid' | 'ask'> {
  const top = highest(quoted, midOf)
  const bottom = lowest(quoted, midOf)
  return {
    gap:
      top && bottom && quoted.length > 1
        ? { amount: top.price - bottom.price, highest: top.venue, lowest: bottom.venue }
        : null,
    bid: highest(quoted, (quote) => quote.bid),
    ask: lowest(quoted, (quote) => quote.ask),
  }
}

export function recordedReading(quotes: Readonly<Record<VenueId, Quote>>): Reading {
  return {
    source: 'recorded',
    at: null,
    venues: fromKeys(VENUE_IDS, (venue) => ({ state: 'recorded', quote: quotes[venue] })),
    live: [],
    ...figures(VENUE_IDS.map((venue) => [venue, quotes[venue]])),
  }
}

interface Feed {
  quotes: readonly Quote[]
  connected: boolean
}

export interface Reader {
  push: (venue: VenueId, quote: Quote) => void
  disconnect: (venue: VenueId) => void
  read: (now: number) => Reading
}

export function createReader(recorded: Reading, startedAt: number, isSampled: (venue: VenueId) => boolean): Reader {
  const feeds = fromKeys(VENUE_IDS, (): Feed => ({ quotes: [], connected: false }))
  let comparing = false

  const isFresh = ({ quotes, connected }: Feed, now: number) =>
    connected && now - (quotes.at(-1)?.at ?? -Infinity) < FRESH_MS

  return {
    push(venue, quote) {
      const feed = feeds[venue]
      feed.connected = true
      if (feed.quotes.at(-1)?.at === quote.at) return
      const since = feed.quotes.findLastIndex((held) => held.at < quote.at - FRESH_MS)
      feed.quotes = [...feed.quotes.slice(Math.max(0, since)), quote]
    },
    disconnect(venue) {
      feeds[venue].connected = false
    },
    read(now) {
      const fresh = VENUE_IDS.filter((venue) => isFresh(feeds[venue], now))
      comparing ||= fresh.length === VENUE_IDS.length || (fresh.length > 0 && now - startedAt > GIVE_UP_MS)
      if (!comparing) return recorded
      const moment = latestMoment(
        fresh.map((venue) => ({ venue, sampled: isSampled(venue), quotes: feeds[venue].quotes })),
      )
      const venues = fromKeys(VENUE_IDS, (venue): VenueReading => {
        const latest = feeds[venue].quotes.at(-1)
        if (!latest) return { state: 'missing', quote: null }
        if (!fresh.includes(venue)) return { state: 'stale', quote: latest }
        return { state: 'live', quote: moment?.quotes.get(venue) ?? latest }
      })
      return {
        source: 'live',
        at: moment?.at ?? null,
        venues,
        live: fresh,
        ...figures(moment ? [...moment.quotes] : []),
      }
    },
  }
}
