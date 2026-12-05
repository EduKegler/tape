import { describe, expect, it } from 'vitest'
import type { Px, Qty } from '@tape/core/fixed'
import { marketKey } from '@tape/core/ids'
import type { Base } from '@tape/core/ids'
import type { MarketSpec } from '@tape/core/market'
import { buildScale } from '@tape/trade/intent'
import { averageEntry, scaleLegs, singleEntry } from './ticket-preview'

const hl: MarketSpec = {
  key: marketKey('hyperliquid', 'BTC' as Base),
  venue: 'hyperliquid',
  base: 'BTC' as Base,
  quote: 'USDC',
  kind: 'perp',
  venueSymbol: 'BTC',
  scale: { px: 1, qty: 5 },
  tick: { kind: 'sigfig', figures: 5 },
  step: 1 as Qty,
}

describe('single entry', () => {
  it('has no entry until both price and size are filled in', () => {
    expect(singleEntry(hl, 'buy', '', '0.001')).toBeNull()
    expect(singleEntry(hl, 'buy', '80000', '')).toBeNull()
  })

  it('has no entry for a size finer than the five decimals the market takes', () => {
    expect(singleEntry(hl, 'buy', '80000', '0.000001')).toBeNull()
  })

  it('prices the order at its notional', () => {
    // 80,000 × 0.001 = 80 USDC, counted in units of 10^-(1+5) = 10^-6 USDC.
    expect(singleEntry(hl, 'buy', '80000', '0.001')).toEqual({
      side: 'buy',
      px: 80000,
      size: 0.001,
      notional: 80_000_000n,
    })
  })
})

describe('average entry', () => {
  it('weighs each leg by its size', () => {
    // 0.001 at 80,000 and 0.001 at 79,000 are 80 + 79 = 159 USDC for 0.002, an average of 159 / 0.002 = 79,500.
    const entry = averageEntry(hl, 'buy', [
      { px: 800000 as Px, size: 100 as Qty },
      { px: 790000 as Px, size: 100 as Qty },
    ])
    expect(entry.notional).toBe(159_000_000n)
    expect(entry.size).toBeCloseTo(0.002)
    expect(entry.px).toBeCloseTo(79500)
    expect(entry.side).toBe('buy')
  })
})

describe('scale legs', () => {
  const values = { size: '0.002', start: '79000', end: '78000', count: '2', skew: '1' }

  it('has legs only for a scale order', () => {
    expect(scaleLegs(hl, 'limit', 'buy', values, 5)).toBeNull()
  })

  it('splits a scale order the way the intent builder does', () => {
    const built = buildScale(hl, { ...values, side: 'buy' }, 5)
    expect(built.ok).toBe(true)
    expect(scaleLegs(hl, 'scale', 'buy', values, 5)).toEqual(built.ok ? built.legs : null)
  })
})
