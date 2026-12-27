import { describe, expect, it } from 'vitest'
import { PINNED_BASES } from '../packages/core/src/ids.ts'
import { refusals } from './market-names.ts'

const venue = (count: number) => [
  ...PINNED_BASES,
  ...Array.from({ length: count - PINNED_BASES.length }, (_, at) => `M${at}`),
]
const before = { binance: venue(100), hyperliquid: venue(100), dydx: venue(20), orderly: venue(60) }

describe('refusals', () => {
  it('takes new markets and a few delistings', () => {
    expect(refusals(before, { ...before, binance: venue(300), hyperliquid: venue(90), dydx: venue(18) })).toEqual([])
  })

  it('refuses a venue that lost more than a tenth of its markets', () => {
    expect(refusals(before, { ...before, hyperliquid: venue(89) })).toEqual(['hyperliquid went from 100 markets to 89'])
  })

  it('takes the smaller list when asked to', () => {
    expect(refusals(before, { ...before, hyperliquid: venue(50) }, true)).toEqual([])
  })

  it('refuses a list without BTC, ETH and SOL, even when asked to take a smaller one', () => {
    const found = { ...before, orderly: [], dydx: before.dydx.filter((base) => base !== 'ETH') }
    expect(refusals(before, found, true)).toEqual(['dydx does not list ETH', 'orderly does not list BTC, ETH, SOL'])
  })
})
