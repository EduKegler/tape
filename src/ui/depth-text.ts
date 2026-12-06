import type { Base } from '@tape/core/ids'
import type { DepthFrame, DepthSide } from '#/core/topics'
import { formatPrice } from './format'

export const amount = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 2 })

export function reachOf(frame: DepthFrame): number | null {
  if (!frame.bids.px.length || !frame.asks.px.length || !frame.mid) return null
  return Math.min(frame.mid - (frame.bids.px.at(-1) ?? frame.mid), (frame.asks.px.at(-1) ?? frame.mid) - frame.mid)
}

function cumAt(side: DepthSide, inside: (px: number) => boolean): number {
  let cumulative = 0
  for (let level = 0; level < side.px.length && inside(side.px[level]!); level++) cumulative = side.cum[level]!
  return cumulative
}

export function depthTotals(
  frame: DepthFrame,
): { lo: number; hi: number; reach: number; bidTotal: number; askTotal: number } | null {
  const reach = reachOf(frame)
  if (reach === null) return null
  const lo = frame.mid - reach
  const hi = frame.mid + reach
  return {
    lo,
    hi,
    reach,
    bidTotal: cumAt(frame.bids, (price) => price >= lo),
    askTotal: cumAt(frame.asks, (price) => price <= hi),
  }
}

export function depthName(frame: DepthFrame, base: Base, decimals: number): string {
  const totals = depthTotals(frame)
  if (!totals) return 'Cumulative order book depth'
  return `Cumulative order book depth. Bids ${amount(totals.bidTotal)} ${base}, asks ${amount(totals.askTotal)} ${base} within ±${formatPrice(totals.reach, decimals)} of mid ${formatPrice(frame.mid, decimals)}.`
}
