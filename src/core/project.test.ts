import type { Book, BookSync } from '@tape/core/book'
import { toPx, toQty } from '@tape/core/fixed'
import { marketKey, toBase } from '@tape/core/ids'
import type { VenueId } from '@tape/core/ids'
import { emptyTape } from '@tape/core/market'
import { describe, expect, it } from 'vitest'
import { projectCompare } from './project'
import type { MarketView } from './project'
import { topicKey } from './topics'

const BTC = toBase('BTC')

function book(bid: number, ask: number): Book {
  return {
    bids: { side: 'bid', prices: [toPx(bid)], qty: new Map([[toPx(bid), toQty(1)]]) },
    asks: { side: 'ask', prices: [toPx(ask)], qty: new Map([[toPx(ask), toQty(1)]]) },
    lastSeq: null,
    time: 0,
  }
}

function view(venue: VenueId, bid: number, ask: number, status: 'live' | 'stale'): MarketView {
  const sync: BookSync =
    status === 'live'
      ? { phase: 'live', epoch: 0, book: book(bid, ask) }
      : { phase: 'awaiting-snapshot', epoch: 1, buffer: [], previous: book(bid, ask) }
  return {
    spec: {
      key: marketKey(venue, BTC),
      venue,
      base: BTC,
      quote: 'USD',
      kind: 'perp',
      venueSymbol: 'BTC',
      scale: { px: 1, qty: 0 },
      tick: { kind: 'fixed', tick: toPx(5) },
      step: toQty(1),
    },
    sync,
    trades: emptyTape(),
    candles: new Map(),
    status,
    liveAt: 0,
    bookReadAt: 0,
  }
}

const key = topicKey({ kind: 'compare', base: BTC })

describe('projectCompare', () => {
  it('leaves a reconnecting venue out of the best price and the basis median', () => {
    const frame = projectCompare(
      key,
      {
        binance: view('binance', 1010, 1020, 'stale'),
        hyperliquid: view('hyperliquid', 1000, 1015, 'live'),
        dydx: view('dydx', 995, 1010, 'live'),
      },
      new Set(),
      0,
    )
    const row = (venue: VenueId) => frame.rows.find((candidate) => candidate.venue === venue)
    expect(row('binance')).toMatchObject({ status: 'stale', bestBid: false, bestAsk: false, basisBps: '+99.50' })
    expect(row('hyperliquid')).toMatchObject({ bestBid: true, bestAsk: false, basisBps: '+24.88' })
    expect(row('dydx')).toMatchObject({ bestBid: false, bestAsk: true, basisBps: '-24.88' })
  })

  it('marks no best price and no basis when every quoting venue is reconnecting', () => {
    const frame = projectCompare(
      key,
      {
        binance: view('binance', 1010, 1020, 'stale'),
        hyperliquid: view('hyperliquid', 1000, 1015, 'stale'),
      },
      new Set(),
      0,
    )
    const quoted = frame.rows.filter((row) => row.bid !== '')
    expect(quoted).toHaveLength(2)
    for (const row of quoted) expect(row).toMatchObject({ bestBid: false, bestAsk: false, basisBps: '' })
  })
})
