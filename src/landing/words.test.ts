import { VENUE_IDS } from '@tape/core/ids'
import type { VenueId } from '@tape/core/ids'
import { fromKeys } from '@tape/core/record'
import { describe, expect, it } from 'vitest'
import { createReader, recordedReading } from './readings'
import { gapWords, utcMinute, venueState, pictureWords } from './words'

const RECORDED_AT = Date.UTC(2026, 11, 26, 0, 7)
const recorded = recordedReading(
  fromKeys(VENUE_IDS, (venue) => ({
    at: 0,
    bid: venue === 'binance' ? 1_300 : 100,
    ask: venue === 'binance' ? 1_300 : 100,
  })),
)

function readingOf(mids: Partial<Record<VenueId, number>>) {
  const reader = createReader(recorded, 0, () => false)
  for (const venue of VENUE_IDS) {
    const mid = mids[venue]
    if (mid !== undefined) reader.push(venue, { at: 7_000, bid: mid, ask: mid })
  }
  return reader.read(7_001)
}

describe('the gap in words', () => {
  it('dates a recorded gap', () => {
    expect(gapWords(recorded, RECORDED_AT)).toMatchObject({
      apart: '$1,200 apart',
      measure: 'BTC mid prices',
      state: { text: 'Recorded Dec 26, 2026, 00:07 UTC', tone: 'warn' },
    })
  })

  it('counts and names the venues a gap leaves out', () => {
    const words = gapWords(readingOf({ binance: 148, hyperliquid: 100 }), RECORDED_AT)
    expect(words.from).toBe('Binance highest, Hyperliquid lowest.')
    expect(words.state.text).toBe('2 of 4 venues live. Missing dYdX and Orderly.')
  })

  it('gives no gap figure, and nothing it measures, for one live venue', () => {
    expect(gapWords(readingOf({ hyperliquid: 100 }), RECORDED_AT)).toMatchObject({
      apart: 'No gap available',
      measure: '',
      from: 'Only Hyperliquid is live.',
    })
  })

  it('does not call one venue the only live one while two wait for a common moment', () => {
    const reader = createReader(recorded, 0, () => true)
    reader.push('binance', { at: 6_000, bid: 100, ask: 100 })
    reader.push('dydx', { at: 7_000, bid: 100, ask: 100 })
    expect(gapWords(reader.read(7_001), RECORDED_AT)).toMatchObject({
      apart: 'No gap available',
      from: 'Waiting for prices read at the same time.',
    })
  })

  it('does not name a highest venue when the gap is under a dollar', () => {
    const words = gapWords(readingOf({ binance: 100.4, hyperliquid: 100, dydx: 100, orderly: 100 }), RECORDED_AT)
    expect(words).toMatchObject({ apart: 'Under $1 apart', from: '4 live venues.', state: { text: 'Live now' } })
  })
})

describe('a venue in words', () => {
  it('says when a price that stopped was last read', () => {
    const at = Date.UTC(2026, 11, 26, 9, 5, 3)
    expect(venueState({ state: 'stale', quote: { at, bid: 1, ask: 1 } }, RECORDED_AT).text).toBe(
      'Last update 09:05:03 UTC',
    )
  })

  it('writes midnight as 00', () => {
    expect(utcMinute(Date.UTC(2027, 0, 1))).toBe('Jan 1, 2027, 00:00 UTC')
  })
})

describe('a saved picture', () => {
  it('says what the figure measures and when the prices were recorded', () => {
    const { note, taken } = pictureWords(recorded, Date.UTC(2026, 11, 26, 16, 47), Date.UTC(2027, 0, 2))
    expect(note).toMatch(/^BTC mid prices\. /)
    expect(taken).toBe('Recorded Dec 26, 2026, 16:47 UTC')
  })

  it('carries the time it was taken when the prices are live', () => {
    const live = { ...recorded, source: 'live' as const }
    expect(pictureWords(live, 0, Date.UTC(2027, 0, 2, 9, 5)).taken).toBe('Captured Jan 2, 2027, 09:05 UTC')
  })
})
