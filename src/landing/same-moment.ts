import type { VenueId } from '@tape/core/ids'

export interface Quote {
  readonly at: number
  readonly bid: number
  readonly ask: number
}

/** One venue's quotes, oldest first. */
export interface Timeline {
  readonly venue: VenueId
  /** The venue sends whole books now and then, so its price between two of them is unknown. */
  readonly sampled: boolean
  readonly quotes: readonly Quote[]
}

export interface Moment {
  readonly at: number
  readonly quotes: ReadonlyMap<VenueId, Quote>
}

const SAME_MOMENT_MS = 300

function nearest(quotes: readonly Quote[], at: number): Quote | undefined {
  const distance = (quote: Quote) => Math.abs(quote.at - at)
  const close = quotes.filter((quote) => distance(quote) <= SAME_MOMENT_MS)
  return close.toSorted((left, right) => distance(left) - distance(right))[0]
}

const standing = (quotes: readonly Quote[], at: number) => quotes.findLast((quote) => quote.at <= at)

/** The latest moment at which every venue has a quote read within `SAME_MOMENT_MS` of the others. */
export function latestMoment(timelines: readonly Timeline[]): Moment | null {
  const sampled = timelines.filter((timeline) => timeline.sampled)
  const clocks = sampled.length > 0 ? sampled : timelines
  const times = clocks
    .flatMap((timeline) => timeline.quotes.map((quote) => quote.at))
    .sort((left, right) => right - left)
  for (const at of times) {
    const quotes = new Map<VenueId, Quote>()
    for (const timeline of timelines) {
      const quote = (timeline.sampled ? undefined : standing(timeline.quotes, at)) ?? nearest(timeline.quotes, at)
      if (quote) quotes.set(timeline.venue, quote)
    }
    if (quotes.size === timelines.length) return { at, quotes }
  }
  return null
}
