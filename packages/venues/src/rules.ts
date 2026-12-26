import { wireDecimal } from '@tape/core/fixed'
import type { Base, VenueId } from '@tape/core/ids'
import type { MarketSpec } from '@tape/core/market'

/** A market's order rules as decimals to read, with no trailing zeros. */
export interface MarketRules {
  readonly symbol: string
  /** The fixed price step, or the most decimals a price takes on a venue whose step depends on the price. */
  readonly price: { readonly step: string } | { readonly decimals: number }
  readonly sizeStep: string
  /** The least an order may be worth, in the quote currency. Null where the venue publishes none. */
  readonly minOrder: string | null
}

export function rulesOf({ venueSymbol, scale, tick, step, minNotional }: MarketSpec): MarketRules {
  return {
    symbol: venueSymbol,
    price: tick.kind === 'fixed' ? { step: wireDecimal(tick.tick, scale.px) } : { decimals: scale.px },
    sizeStep: wireDecimal(step, scale.qty),
    minOrder: minNotional === undefined ? null : wireDecimal(minNotional, scale.px),
  }
}

const fixed = (symbol: string, priceStep: string, sizeStep: string, minOrder: string | null = null): MarketRules => ({
  symbol,
  price: { step: priceStep },
  sizeStep,
  minOrder,
})

const hyperliquid = (symbol: string, decimals: number, sizeStep: string): MarketRules => ({
  symbol,
  price: { decimals },
  sizeStep,
  minOrder: '10',
})

const RECORDED: Readonly<Record<VenueId, Readonly<Record<string, MarketRules>>>> = {
  binance: {
    BTC: fixed('BTCUSDT', '0.01', '0.00001'),
    ETH: fixed('ETHUSDT', '0.01', '0.0001'),
    SOL: fixed('SOLUSDT', '0.01', '0.001'),
  },
  hyperliquid: {
    BTC: hyperliquid('BTC', 1, '0.00001'),
    ETH: hyperliquid('ETH', 2, '0.0001'),
    SOL: hyperliquid('SOL', 4, '0.01'),
  },
  dydx: {
    BTC: fixed('BTC-USD', '1', '0.0001'),
    ETH: fixed('ETH-USD', '0.1', '0.001'),
    SOL: fixed('SOL-USD', '0.01', '0.1'),
  },
  orderly: {
    BTC: fixed('PERP_BTC_USDC', '0.1', '0.00001', '10'),
    ETH: fixed('PERP_ETH_USDC', '0.01', '0.0001', '10'),
    SOL: fixed('PERP_SOL_USDC', '0.001', '0.01', '10'),
  },
}

/** The rules each venue's mainnet publishes for the pinned markets, known before any read. Null for any other market. */
export function recordedRules(venue: VenueId, base: Base): MarketRules | null {
  return RECORDED[venue][base] ?? null
}
