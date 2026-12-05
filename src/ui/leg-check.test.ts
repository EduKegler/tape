import { describe, expect, it } from 'vitest'
import type { Qty } from '@tape/core/fixed'
import { marketKey } from '@tape/core/ids'
import type { Base } from '@tape/core/ids'
import type { MarketSpec } from '@tape/core/market'
import { toDecimal } from '@tape/trade/types'
import type { Position } from '@tape/trade/types'
import { legCheck } from './leg-check'

const btc: MarketSpec = {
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
const long: Position = {
  symbol: 'BTC',
  side: 'long',
  size: toDecimal('0.0025'),
  entry: toDecimal('80000'),
  mark: null,
  unrealizedPnl: toDecimal('1'),
  liquidation: null,
  leverage: null,
}
const ctx = { spec: btc, position: long }
const touch = { bid: 80000, ask: 80010, mid: 80005 }

describe('leg check', () => {
  it('says nothing about an empty field', () => {
    expect(legCheck(ctx, touch, 'tp', '')).toEqual({ error: undefined, warning: undefined })
  })

  it('refuses a price that is not a number before it looks at the book', () => {
    const { error } = legCheck(ctx, touch, 'tp', 'abc')
    expect(error).toEqual(expect.any(String))
    expect(error).not.toBe('')
  })

  // The pairs come from the protect check's own test, on a bid of 80,000 and an ask of 80,010.
  it('wants a take profit on a long above the ask', () => {
    expect(legCheck(ctx, touch, 'tp', '80005').error).toEqual(expect.any(String))
    expect(legCheck(ctx, touch, 'tp', '80011').error).toBeUndefined()
  })

  it('wants a stop loss on a long below the bid', () => {
    expect(legCheck(ctx, touch, 'sl', '80001').error).toEqual(expect.any(String))
    expect(legCheck(ctx, touch, 'sl', '79999').error).toBeUndefined()
  })
})
