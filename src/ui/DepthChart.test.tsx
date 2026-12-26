import { afterEach, describe, expect, it, vi } from 'vitest'
import { marketKey, toBase } from '@tape/core/ids'
import { topicKey } from '#/core/topics'
import type { DepthFrame } from '#/core/topics'
import { feedableHub, renderWithApp } from '#/test/render'
import { DepthChart } from './DepthChart'

const market = marketKey('hyperliquid', toBase('BTC'))
const frame = (version: number, bidPx: readonly number[], askCum: readonly number[]): DepthFrame => ({
  kind: 'depth',
  key: topicKey({ kind: 'depth', market }),
  version,
  status: 'live',
  liveAt: Date.now(),
  readAt: Date.now(),
  bids: { px: new Float64Array(bidPx), cum: new Float64Array([1, 3, 6]) },
  asks: { px: new Float64Array([101, 102, 104]), cum: new Float64Array(askCum) },
  mid: 100.5,
})

afterEach(() => {
  vi.useRealTimers()
})

describe('depth chart', () => {
  it('names the chart with the totals and mid it draws, at most every five seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const { hub, send } = feedableHub([frame(1, [100, 99, 98], [2, 5, 9])])
    const screen = await renderWithApp(<DepthChart market={market} base={toBase('BTC')} />, { hub })
    // Reach is min(100.5 - 98, 104 - 100.5) = 2.5, so 98 to 103: bids sum to 6 and asks to 5, as 104 falls outside.
    await expect
      .element(
        screen.getByRole('img', {
          name: 'Cumulative order book depth. Bids 6 BTC, asks 5 BTC within ±2.5 of mid 100.5.',
        }),
      )
      .toBeInTheDocument()
    // The deepest bid moves up to 98.5, so the reach is min(100.5 - 98.5, 104 - 100.5) = 2 and the aside shows it at once.
    send(frame(2, [100, 99, 98.5], [4, 8, 9]))
    await expect.element(screen.getByText('±2 from mid')).toBeInTheDocument()
    await expect
      .element(
        screen.getByRole('img', {
          name: 'Cumulative order book depth. Bids 6 BTC, asks 5 BTC within ±2.5 of mid 100.5.',
        }),
      )
      .toBeInTheDocument()
    vi.setSystemTime(Date.now() + 5_000)
    // 98.5 to 102.5: all three bids sum to 6, and the asks at 101 and 102 to 8.
    send(frame(3, [100, 99, 98.5], [4, 8, 9]))
    await expect
      .element(
        screen.getByRole('img', {
          name: 'Cumulative order book depth. Bids 6 BTC, asks 8 BTC within ±2 of mid 100.5.',
        }),
      )
      .toBeInTheDocument()
  })
})
