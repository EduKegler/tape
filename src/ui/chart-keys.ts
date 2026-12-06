import { formatPct, formatPrice } from './format'

type Range = { readonly from: number; readonly to: number }
type Prices = { readonly open: number; readonly high: number; readonly low: number; readonly close: number }

export const ZOOM: Readonly<Record<string, number>> = { '+': 0.8, '=': 0.8, '-': 1.25 }

/** A key the chart takes: none with Ctrl, Meta or Alt, which belong to the browser. Shift stays, since + needs it. */
export function ownKey(event: {
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly altKey: boolean
}): boolean {
  return !event.ctrlKey && !event.metaKey && !event.altKey
}

export const CHART_KEYS =
  'Left and right arrows move between candles, Home and End go to the first and the latest, plus and minus zoom, Escape clears.'

/** The bar a key moves the crosshair to, or null for a key the chart does not take. The first arrow lands on the latest bar. */
export function stepTo(key: string, at: number | null, count: number): number | null {
  if (count === 0) return null
  const latest = count - 1
  switch (key) {
    case 'ArrowLeft':
      return at === null ? latest : Math.max(0, at - 1)
    case 'ArrowRight':
      return at === null ? latest : Math.min(latest, at + 1)
    case 'Home':
      return 0
    case 'End':
      return latest
    default:
      return null
  }
}

/** The visible range moved just enough to show `index`, or null when it already shows. */
export function showing(range: Range, index: number): Range | null {
  if (index < range.from) return { from: index, to: range.to - (range.from - index) }
  if (index > range.to) return { from: range.from + (index - range.to), to: index }
  return null
}

/** `range` scaled by `factor` around `anchor`, which stays where it is on screen. */
export function zoomed(range: Range, factor: number, anchor: number): Range {
  return { from: anchor - (anchor - range.from) * factor, to: anchor + (range.to - anchor) * factor }
}

/** One sentence on the loaded candles for a screen reader: count, highest high, lowest low, change. Empty for none. */
export function candleSummary(bars: readonly Prices[], decimals: number): string {
  const first = bars[0]
  const last = bars.at(-1)
  if (!first || !last) return ''
  const high = Math.max(...bars.map((bar) => bar.high))
  const low = Math.min(...bars.map((bar) => bar.low))
  const change = formatPct(((last.close - first.open) / first.open) * 100)
  const count = bars.length === 1 ? '1 candle' : `${bars.length} candles`
  return `${count}. High ${formatPrice(high, decimals)}, low ${formatPrice(low, decimals)}, change ${change} from the first open to the last close.`
}

/** What a screen reader hears when the crosshair lands on a bar. */
export function spokenCandle(when: string, bar: Prices, decimals: number): string {
  const price = (value: number) => formatPrice(value, decimals)
  return `${when}: open ${price(bar.open)}, high ${price(bar.high)}, low ${price(bar.low)}, close ${price(bar.close)}`
}
