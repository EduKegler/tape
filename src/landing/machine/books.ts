import { VENUE_IDS } from '@tape/core/ids'
import type { DepthFrame, DepthSide } from '#/core/topics'
import type { Market } from '../market'
import { midOf } from '../readings'
import { COLUMNS } from './geometry'
import sample from './sample.json'

const USD_TOP = Math.log1p(5000)
/** Bar height, 0 to 1: the log of the dollars resting in one bucket, the same for every venue. $5m reaches the top. */
export const heightOf = (usd: number): number => Math.min(1, Math.log1p(usd / 1000) / USD_TOP)

const RECORDED_FIRST = Math.round(sample.centre) - COLUMNS / 2

export interface Trade {
  readonly index: number
  readonly price: number
  readonly usd: number
  readonly isBuy: boolean
}

export interface Books {
  readonly recordedFrames: number
  readonly recordedFirst: number
  readonly isRecorded: () => boolean
  /** The middle of the venues' prices, which every ring is centred on. */
  readonly centre: () => number
  /** Fills `out` with the heights of the one-dollar buckets that start at `first`. */
  readonly row: (index: number, first: number, out: Float64Array) => void
  readonly recordedRow: (index: number, frame: number, out: Float64Array) => void
  /** Dollars resting in the one-dollar bucket that starts at `price`. */
  readonly usdAt: (index: number, price: number) => number
  readonly midAt: (index: number) => number | null
  /** Moves the recording on, and returns the recorded trades of the frames it passed. */
  readonly play: (now: number) => readonly Trade[]
}

function eachLevel(frame: DepthFrame | undefined, visit: (price: number, usd: number) => void) {
  const walk = ({ px, cum }: DepthSide) => {
    let before = 0
    px.forEach((price, level) => {
      const total = cum[level] ?? before
      visit(price, price * (total - before))
      before = total
    })
  }
  if (!frame) return
  walk(frame.bids)
  walk(frame.asks)
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((left, right) => left - right)
  const half = sorted.length >> 1
  const upper = sorted[half] ?? 0
  return sorted.length % 2 ? upper : ((sorted[half - 1] ?? upper) + upper) / 2
}

export function createBooks(market: Pick<Market, 'reading' | 'depth'>, startedAt: number): Books {
  const heights = Uint8Array.from(atob(sample.rows), (char) => char.charCodeAt(0))
  let frame = 0
  let centre = sample.centre
  const heightAt = (index: number, at: number, slot: number) =>
    (heights[(at * VENUE_IDS.length + index) * COLUMNS + slot] ?? 0) / 255
  const isRecorded = () => market.reading.get().source === 'recorded'
  const quoteOf = (index: number) => {
    const venue = VENUE_IDS[index]
    return venue ? market.reading.get().venues[venue].quote : null
  }
  const depthOf = (index: number) => {
    const venue = VENUE_IDS[index]
    return venue && quoteOf(index) ? market.depth(venue) : undefined
  }
  const midAt = (index: number) => {
    const quote = quoteOf(index)
    return quote && midOf(quote)
  }
  return {
    recordedFrames: sample.frames,
    recordedFirst: RECORDED_FIRST,
    isRecorded,
    midAt,
    centre() {
      if (isRecorded()) return sample.centre
      const mids = VENUE_IDS.flatMap((_, index) => midAt(index) ?? [])
      if (mids.length > 0) centre = median(mids)
      return centre
    },
    row(index, first, out) {
      out.fill(0)
      eachLevel(depthOf(index), (price, usd) => {
        const slot = Math.floor(price) - first
        if (slot >= 0 && slot < COLUMNS) out[slot] = (out[slot] ?? 0) + usd
      })
      out.forEach((usd, slot) => {
        out[slot] = heightOf(usd)
      })
    },
    recordedRow(index, at, out) {
      for (let slot = 0; slot < COLUMNS; slot++) out[slot] = heightAt(index, at, slot)
    },
    usdAt(index, price) {
      if (isRecorded()) {
        const slot = price - RECORDED_FIRST
        return slot < 0 || slot >= COLUMNS ? 0 : Math.expm1(heightAt(index, frame, slot) * USD_TOP) * 1000
      }
      let usd = 0
      eachLevel(depthOf(index), (level, dollars) => {
        if (Math.floor(level) === price) usd += dollars
      })
      return usd
    },
    play(now) {
      const next = Math.floor(Math.max(0, now - startedAt) / sample.stepMs) % sample.frames
      if (next === frame || !isRecorded()) return []
      frame = next
      return sample.trades.flatMap(([at, index, price, qty, isBuy]) =>
        at === frame && index !== undefined && price !== undefined && qty !== undefined
          ? { index, price, usd: price * qty, isBuy: isBuy === 1 }
          : [],
      )
    },
  }
}
