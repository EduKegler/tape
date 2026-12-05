import { describe, expect, it } from 'vitest'
import type { Qty } from '@tape/core/fixed'
import { marketKey } from '@tape/core/ids'
import type { Base } from '@tape/core/ids'
import type { MarketSpec } from '@tape/core/market'
import { toDecimal } from '@tape/trade/types'
import type { OpenOrder, OrderExit, OrderRef } from '@tape/trade/types'
import { armedLeg, plainPrice, typed } from './manage'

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
const order = (ref: string, exit: OrderExit, px: string | null = '90000'): OpenOrder => ({
  ref: ref as OrderRef,
  symbol: 'BTC',
  side: 'sell',
  kind: 'Trigger',
  px: px === null ? null : toDecimal(px),
  size: toDecimal(exit.whole ? '0' : '0.001'),
  reduceOnly: true,
  placedAt: 0,
  cancelable: true,
  exit,
})
const whole = { wholeExits: true }

describe('typed', () => {
  it('reads a price with thousands separators', () => {
    expect(typed('1,234.5')).toBe(1234.5)
  })

  it('has no number for an empty or unreadable field', () => {
    expect(typed('')).toBeNaN()
    expect(typed('   ')).toBeNaN()
    expect(typed('abc')).toBeNaN()
  })
})

describe('plain price', () => {
  it('rounds to the tick and shows only the decimals the tick leaves', () => {
    // Five significant figures leave a one dollar tick at 80,000, so 80,000.04 rounds to 80,000 with no decimals.
    expect(plainPrice(hl, 80000.04)).toBe('80000')
  })
})

describe('armed leg', () => {
  const takeProfit = order('3:1', { kind: 'tp', whole: true })

  it('finds the resting take profit that stands for the position', () => {
    expect(armedLeg([takeProfit], 'BTC', 'tp', whole)).toBe(takeProfit)
  })

  it('has no armed leg without a price', () => {
    expect(armedLeg([order('3:1', { kind: 'tp', whole: true }, null)], 'BTC', 'tp', whole)).toBeUndefined()
  })

  it('has no stop loss when only a take profit rests', () => {
    expect(armedLeg([takeProfit], 'BTC', 'sl', whole)).toBeUndefined()
  })

  it('passes over a leg of the other kind of exit than the venue keeps', () => {
    expect(armedLeg([order('3:2', { kind: 'tp', whole: false })], 'BTC', 'tp', whole)).toBeUndefined()
  })
})
