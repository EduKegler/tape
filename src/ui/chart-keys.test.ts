import { describe, expect, it } from 'vitest'
import { candleSummary, ownKey, showing, spokenCandle, stepTo, zoomed } from './chart-keys'

const plain = { ctrlKey: false, metaKey: false, altKey: false }

// The six bars of packages/venues/src/__fixtures__/hyperliquid.candleSnapshot.json, 01:34 to 01:39 UTC.
const SNAPSHOT = [
  { open: 80715, high: 80722, low: 80656, close: 80682 },
  { open: 80682, high: 80707, low: 80655, close: 80656 },
  { open: 80656, high: 80656, low: 80620, close: 80645 },
  { open: 80645, high: 80696, low: 80645, close: 80690 },
  { open: 80691, high: 80692, low: 80595, close: 80596 },
  { open: 80596, high: 80614, low: 80581, close: 80609 },
]

describe('stepTo', () => {
  it('lands the first arrow on the latest bar', () => {
    expect(stepTo('ArrowLeft', null, 6)).toBe(5)
    expect(stepTo('ArrowRight', null, 6)).toBe(5)
  })

  it('moves one bar per arrow and stops at either end', () => {
    expect(stepTo('ArrowLeft', 5, 6)).toBe(4)
    expect(stepTo('ArrowLeft', 0, 6)).toBe(0)
    expect(stepTo('ArrowRight', 5, 6)).toBe(5)
    expect(stepTo('ArrowRight', 2, 6)).toBe(3)
  })

  it('goes to the first bar on Home and the latest on End', () => {
    expect(stepTo('Home', 3, 6)).toBe(0)
    expect(stepTo('End', 0, 6)).toBe(5)
  })

  it('takes no other key, and no key without bars', () => {
    expect(stepTo('Tab', 2, 6)).toBeNull()
    expect(stepTo('ArrowLeft', null, 0)).toBeNull()
  })
})

describe('ownKey', () => {
  it('takes a key alone or with Shift', () => {
    expect(ownKey(plain)).toBe(true)
    const shifted = { ...plain, shiftKey: true }
    expect(ownKey(shifted)).toBe(true)
  })

  it('leaves a key with Ctrl, Meta or Alt to the browser', () => {
    expect(ownKey({ ...plain, ctrlKey: true })).toBe(false)
    expect(ownKey({ ...plain, metaKey: true })).toBe(false)
    expect(ownKey({ ...plain, altKey: true })).toBe(false)
  })
})

describe('showing', () => {
  it('keeps a range that already shows the bar', () => {
    expect(showing({ from: 10, to: 40 }, 20)).toBeNull()
    expect(showing({ from: 10, to: 40 }, 10)).toBeNull()
  })

  it('moves the range just enough to show the bar', () => {
    expect(showing({ from: 10, to: 40 }, 5)).toEqual({ from: 5, to: 35 })
    expect(showing({ from: 10, to: 40 }, 45)).toEqual({ from: 15, to: 45 })
  })
})

describe('zoomed', () => {
  it('scales the range around the anchor', () => {
    expect(zoomed({ from: 0, to: 40 }, 0.8, 40)).toEqual({ from: 8, to: 40 })
    expect(zoomed({ from: 0, to: 40 }, 1.25, 20)).toEqual({ from: -5, to: 45 })
  })
})

describe('candleSummary', () => {
  it('gives the count, the highest high, the lowest low and the change from the first open to the last close', () => {
    // (80,609 - 80,715) / 80,715 = -0.1313%.
    expect(candleSummary(SNAPSHOT, 1)).toBe(
      '6 candles. High 80,722, low 80,581, change -0.13% from the first open to the last close.',
    )
  })

  it('counts one candle in the singular', () => {
    expect(candleSummary(SNAPSHOT.slice(0, 1), 1)).toMatch(/^1 candle\. /)
  })

  it('says nothing without candles', () => {
    expect(candleSummary([], 1)).toBe('')
  })
})

describe('spokenCandle', () => {
  it('reads the time, then open, high, low and close', () => {
    expect(spokenCandle('01:35', { open: 80682, high: 80707, low: 80655, close: 80656 }, 1)).toBe(
      '01:35: open 80,682, high 80,707, low 80,655, close 80,656',
    )
  })
})
