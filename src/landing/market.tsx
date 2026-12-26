import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useSelector } from '@tanstack/react-store'
import { createStore } from '@tanstack/store'
import type { Store } from '@tanstack/store'
import { VENUE_IDS, marketKey, toBase } from '@tape/core/ids'
import type { VenueId } from '@tape/core/ids'
import { fromKeys } from '@tape/core/record'
import { useFrameEffect } from '#/client/hooks'
import type { DepthFrame, TradeRow } from '#/core/topics'
import { VENUES } from '#/site'
import { reducedMotion } from '#/wallet/motion'
import { createReader, midOf, recordedReading } from './readings'
import type { Reader, Reading } from './readings'
import recording from './recorded.json'

export const BTC = toBase('BTC')
export const RECORDED_AT = Date.parse(recording.at)

const HISTORY_MS = 60_000
const READ_MS = 100
const CALM_READ_MS = 1_000
/** A tab that comes back gets its frames a moment later, and until then its old quotes are not a lost connection. */
const WAKE_MS = 1_000

type Mids = Readonly<Partial<Record<VenueId, number>>>

export interface Point {
  readonly at: number
  readonly mids: Mids
}

export interface VenueTrade {
  readonly venue: VenueId
  readonly price: number
  readonly usd: number
  readonly isBuy: boolean
}

export interface Market {
  readonly reading: Store<Reading>
  /** The venue's last whole book. */
  readonly depth: (venue: VenueId) => DepthFrame | undefined
  readonly keepDepth: (venue: VenueId, frame: DepthFrame) => void
  readonly tellTrades: (trades: readonly VenueTrade[]) => void
  readonly onTrades: (listener: (trades: readonly VenueTrade[]) => void) => () => void
  readonly history: () => readonly Point[]
  readonly reader: Reader
  readonly read: () => void
}

type Tops = readonly (readonly number[])[]

const quotesOf = (tops: Tops, at: number) =>
  fromKeys(VENUE_IDS, (venue) => {
    const [bid = 0, ask = 0] = tops[VENUE_IDS.indexOf(venue)] ?? []
    return { at, bid, ask }
  })

const RECORDED = recordedReading(quotesOf(recording.quotes.at(-1) ?? [], RECORDED_AT))

const midsOf = (reading: Reading): Mids =>
  Object.fromEntries(reading.live.map((venue) => [venue, midOf(reading.venues[venue].quote!)]))

function createMarket(): Market {
  const reader = createReader(RECORDED, Date.now(), (venue) => VENUES[venue].book.protocol === 'snapshots')
  const reading = createStore<Reading>(RECORDED)
  let history: readonly Point[] = recording.quotes.map((tops, index) => {
    const quotes = quotesOf(tops, 0)
    return { at: RECORDED_AT + index * recording.everyMs, mids: fromKeys(VENUE_IDS, (venue) => midOf(quotes[venue])) }
  })
  const depths = new Map<VenueId, DepthFrame>()
  const listeners = new Set<(trades: readonly VenueTrade[]) => void>()
  return {
    reading,
    reader,
    depth: (venue) => depths.get(venue),
    keepDepth: (venue, frame) => depths.set(venue, frame),
    tellTrades: (trades) => listeners.forEach((listener) => listener(trades)),
    onTrades(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    history: () => history,
    read() {
      const now = Date.now()
      const next = reader.read(now)
      if (next.source === 'live') {
        const kept = reading.get().source === 'live' ? history : []
        const last = kept.at(-1)
        const mids = midsOf(next)
        const isNew = last?.at !== next.at || VENUE_IDS.some((venue) => last.mids[venue] !== mids[venue])
        const from = kept.findLastIndex((point) => point.at < now - HISTORY_MS)
        history = [...kept.slice(Math.max(0, from)), ...(isNew ? [{ at: next.at ?? now, mids }] : [])]
      }
      reading.setState(() => next)
    },
  }
}

const MarketContext = createContext<Market | null>(null)

export function useMarket(): Market {
  const market = useContext(MarketContext)
  if (!market) throw new Error('The landing page reads its market inside MarketProvider')
  return market
}

export function useReading<T>(select: (reading: Reading) => T, compare?: (left: T, right: T) => boolean): T {
  return useSelector(useMarket().reading, select, compare ? { compare } : undefined)
}

function Quotes({ venue, market }: { readonly venue: VenueId; readonly market: Market }) {
  const { reader, keepDepth } = market
  useFrameEffect({ kind: 'depth', market: marketKey(venue, BTC) }, (frame) => {
    const { status, readAt, bids, asks } = frame
    const bid = bids.px[0]
    const ask = asks.px[0]
    if (status !== 'live') reader.disconnect(venue)
    else if (readAt !== null && bid !== undefined && ask !== undefined) {
      keepDepth(venue, frame)
      reader.push(venue, { at: readAt, bid, ask })
    }
  })
  return null
}

const plain = (decimal: string) => Number(decimal.replaceAll(',', ''))

function VenueTrades({ venue }: { readonly venue: VenueId }) {
  const market = useMarket()
  const known = useRef<ReadonlySet<string> | null>(null)
  useFrameEffect({ kind: 'trades', market: marketKey(venue, BTC) }, ({ rows }) => {
    // The first frame is the venue's history.
    const isNew = (row: TradeRow) => known.current?.has(row.id) === false
    const fresh = rows.filter(isNew)
    known.current = new Set(rows.map((row) => row.id))
    if (fresh.length === 0 || document.hidden || market.reading.get().source !== 'live') return
    market.tellTrades(
      fresh.map(({ px, qty, side }) => ({
        venue,
        price: plain(px),
        usd: plain(px) * plain(qty),
        isBuy: side === 'buy',
      })),
    )
  })
  return null
}

/** Trades cost four more streams, so only a page that shows them asks. */
export const TradeFeed = () => VENUE_IDS.map((venue) => <VenueTrades key={venue} venue={venue} />)

export function MarketProvider({ children }: { readonly children: ReactNode }) {
  const [market] = useState(createMarket)
  useEffect(() => {
    let wokeAt = -Infinity
    const wake = () => {
      if (!document.hidden) wokeAt = performance.now()
    }
    const timer = setInterval(
      () => {
        if (!document.hidden && performance.now() - wokeAt > WAKE_MS) market.read()
      },
      reducedMotion() ? CALM_READ_MS : READ_MS,
    )
    document.addEventListener('visibilitychange', wake)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [market])
  return (
    <MarketContext value={market}>
      {VENUE_IDS.map((venue) => (
        <Quotes key={venue} venue={venue} market={market} />
      ))}
      {children}
    </MarketContext>
  )
}
