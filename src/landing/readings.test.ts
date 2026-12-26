import { describe, expect, it } from 'vitest'
import { VENUE_IDS } from '@tape/core/ids'
import type { VenueId } from '@tape/core/ids'
import { fromKeys } from '@tape/core/record'
import { venues } from '@tape/venues/index'
import fastMove from './__fixtures__/fast-move.json'
import { createReader, midOf, recordedReading } from './readings'
import type { Reading } from './readings'
import type { Quote } from './same-moment'

const VENUES = venues('mainnet')
const isSampled = (venue: VenueId) => VENUES[venue].book.protocol === 'snapshots'
const RECORDED = recordedReading(fromKeys(VENUE_IDS, () => ({ at: 0, bid: 100, ask: 102 })))

const reader = () => createReader(RECORDED, 0, isSampled)
const quote = (at: number, mid: number): Quote => ({ at, bid: mid - 1, ask: mid + 1 })

const FAST_MOVE = fastMove.quotes.map(([venue, at, bid, ask]) => ({
  venue: venue as VenueId,
  quote: { at: at as number, bid: bid as number, ask: ask as number },
}))

/** Replays the recorded move as the page reads it, ten times a second. `shift` moves one venue's prices. */
function replayFastMove(shift: Partial<Record<VenueId, number>> = {}) {
  const page = reader()
  const shown: Reading[] = []
  const latest: number[] = []
  const mids = new Map<VenueId, number>()
  let next = 0
  for (let now = 0; now <= 8_000; now += 100) {
    for (; next < FAST_MOVE.length && FAST_MOVE[next]!.quote.at <= now; next++) {
      const { venue, quote: recorded } = FAST_MOVE[next]!
      const by = shift[venue] ?? 0
      const moved = { at: recorded.at, bid: recorded.bid + by, ask: recorded.ask + by }
      page.push(venue, moved)
      mids.set(venue, midOf(moved))
    }
    if (mids.size < VENUE_IDS.length) continue
    shown.push(page.read(now))
    latest.push(Math.max(...mids.values()) - Math.min(...mids.values()))
  }
  return { gaps: shown.flatMap((reading) => reading.gap ?? []).map((gap) => gap.amount), shown, latest }
}

describe('the gap while BTC moves $26 in one second, recorded on 2026-12-26 at 18:25:40 UTC', () => {
  it("leaves out the jump that comes from comparing Binance's new price with Orderly's old one", () => {
    const { gaps, latest } = replayFastMove()
    expect(Math.max(...latest)).toBeCloseTo(69.9, 0)
    // Orderly's faster price feed, recorded at the same time, puts the four at most $47.0 apart.
    expect(Math.max(...gaps)).toBeCloseTo(47, 1)
    expect(gaps.length).toBeGreaterThan(70)
  })

  it('still shows a gap that is really there', () => {
    const { gaps } = replayFastMove({ orderly: -150 })
    expect(Math.min(...gaps)).toBeGreaterThan(150)
  })

  it('takes the four prices and the gap from the same quotes', () => {
    for (const { gap, venues: read } of replayFastMove().shown) {
      if (!gap) continue
      const mids = VENUE_IDS.map((venue) => midOf(read[venue].quote!))
      expect(gap.amount).toBeCloseTo(Math.max(...mids) - Math.min(...mids), 6)
    }
  })
})

describe('which quotes count', () => {
  const four = (at: number, page = reader()) => {
    VENUE_IDS.forEach((venue, index) => page.push(venue, quote(at, 100 + index)))
    return page
  }

  it('shows the recorded reading until all four venues are live', () => {
    const page = reader()
    page.push('binance', quote(100, 100))
    expect(page.read(200).source).toBe('recorded')
    expect(four(300, page).read(300).source).toBe('live')
  })

  it('stops waiting for a venue that never answers, and says which one is missing', () => {
    const page = reader()
    for (const venue of ['binance', 'hyperliquid', 'dydx'] as const) page.push(venue, quote(6_000, 100))
    const shown = page.read(6_001)
    expect(shown.live).toEqual(['binance', 'hyperliquid', 'dydx'])
    expect(shown.venues.orderly.state).toBe('missing')
  })

  it('leaves a quote out of the gap once it is five seconds old', () => {
    const page = four(0)
    for (const venue of ['binance', 'hyperliquid', 'dydx'] as const) page.push(venue, quote(4_999, 100))
    expect(page.read(4_999).venues.orderly.state).toBe('live')
    const shown = page.read(5_000)
    expect(shown.venues.orderly.state).toBe('stale')
    expect(shown.gap?.amount).toBe(0)
  })

  it('leaves a disconnected venue out at once', () => {
    const page = four(0)
    page.read(0)
    page.disconnect('orderly')
    expect(page.read(100).gap?.amount).toBe(2)
  })

  it('compares a venue whose first quote came just after the others', () => {
    const page = reader()
    page.push('hyperliquid', quote(6_000, 100))
    page.push('binance', quote(6_300, 104))
    expect(page.read(6_301).gap?.amount).toBe(4)
  })

  it('does not compare quotes read more than 0.3 seconds apart', () => {
    const page = reader()
    page.push('hyperliquid', quote(6_000, 100))
    page.push('orderly', quote(6_301, 104))
    expect(page.read(6_302).gap).toBeNull()
  })

  it('has no gap with one venue live', () => {
    const page = reader()
    page.push('hyperliquid', quote(6_000, 100))
    const shown = page.read(6_001)
    expect(shown.gap).toBeNull()
    expect(shown.live).toEqual(['hyperliquid'])
  })

  it('names the best sides by venue', () => {
    const shown = four(0).read(0)
    expect(shown.bid).toEqual({ venue: 'orderly', price: 102 })
    expect(shown.ask).toEqual({ venue: 'binance', price: 101 })
    expect(shown.gap).toMatchObject({ amount: 3, highest: 'orderly', lowest: 'binance' })
  })
})
