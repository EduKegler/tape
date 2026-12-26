import { describe, expect, it } from 'vitest'
import { marketKey, toBase } from '@tape/core/ids'
import { topicKey } from '#/core/topics'
import type { DepthFrame } from '#/core/topics'
import { depthName, depthTotals } from './depth-text'

const frame = (askPx: readonly number[]): DepthFrame => ({
  kind: 'depth',
  key: topicKey({ kind: 'depth', market: marketKey('hyperliquid', toBase('BTC')) }),
  version: 1,
  status: 'live',
  liveAt: 0,
  readAt: 0,
  bids: { px: new Float64Array([100, 99, 98]), cum: new Float64Array([1, 3, 6]) },
  asks: { px: new Float64Array(askPx), cum: new Float64Array([2, 5, 9].slice(0, askPx.length)) },
  mid: 100.5,
})

describe('depth totals', () => {
  it('sums each side within the nearer of the two deepest levels from the mid', () => {
    // Reach is min(100.5 - 98, 104 - 100.5) = 2.5, so 98 to 103: the bids sum to 6, the asks to 5, as 104 falls outside.
    expect(depthTotals(frame([101, 102, 104]))).toEqual({ lo: 98, hi: 103, reach: 2.5, bidTotal: 6, askTotal: 5 })
  })

  it('has none for a book with an empty side', () => {
    expect(depthTotals(frame([]))).toBeNull()
  })
})

describe('depth name', () => {
  it('says the totals, the reach and the mid the chart draws', () => {
    expect(depthName(frame([101, 102, 104]), toBase('BTC'), 1)).toBe(
      'Cumulative order book depth. Bids 6 BTC, asks 5 BTC within ±2.5 of mid 100.5.',
    )
  })

  it('names only the chart for a book with an empty side', () => {
    expect(depthName(frame([]), toBase('BTC'), 1)).toBe('Cumulative order book depth')
  })
})
