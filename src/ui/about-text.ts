import type { Base, Network, VenueId } from '@tape/core/ids'
import type { MarketRules } from '@tape/venues/rules'

type AboutMarket = {
  readonly venue: VenueId
  readonly base: Base
  readonly network: Network
  readonly label: string
  readonly host: string
  readonly rules: MarketRules | null
  readonly sendsOrders: boolean
}

type AboutText = { readonly market: string; readonly feed: string; readonly live: string }

const CONTRACT: Record<VenueId, (symbol: string, base: Base) => string> = {
  binance: (symbol, base) => `${symbol} is Binance's ${base}/USDT spot pair, so it has no funding rate.`,
  // Hyperliquid denominates most perps in USDT and takes USDC as collateral, so "quoted in USDC" would be wrong.
  hyperliquid: (symbol) => `${symbol} is a perpetual on Hyperliquid L1 with USDC collateral.`,
  dydx: (symbol) => `${symbol} is a perpetual on dYdX Chain, quoted in USD. The index price is dYdX's oracle price.`,
  orderly: (symbol) =>
    `${symbol} is a perpetual on Orderly Network, quoted in USDC. Tape shows its estimated funding rate per hour.`,
}

const FEED: Record<VenueId, (host: string) => string> = {
  binance: (host) =>
    `Tape starts from a snapshot of up to 1,000 levels per side, then applies deltas from the 100 ms stream at ${host}. If Tape detects a gap in the update IDs, it loads a new snapshot. The depth chart sums up to 400 levels per side.`,
  hyperliquid: (host) =>
    `Tape merges two book snapshots from ${host}. One has up to 20 levels per side. The other has only the top 5 and updates more often.`,
  dydx: (host) =>
    `The public indexer at ${host} sends a book snapshot, then deltas. When a delta locks or crosses the book, Tape removes the levels it reaches on the opposite side.`,
  orderly: (host) =>
    `Each book message from ${host} is a snapshot, so Tape replaces its book each time. Public trades come without an id, so Tape dedupes them by time, price, size and side.`,
}

const minimum = (venue: VenueId, label: string, minOrder: string): string =>
  venue === 'hyperliquid'
    ? `Orders that open, add to, or partially close a position must have a notional value of at least $${minOrder}.`
    : `${label} lists a minimum order value of ${minOrder} USDC.`

function orderRules({ venue, base, label }: AboutMarket, { price, sizeStep, minOrder }: MarketRules): string {
  return [
    'step' in price
      ? `The tick size is ${price.step}.`
      : `Prices take at most 5 significant figures and ${price.decimals} decimal${price.decimals === 1 ? '' : 's'}, or any whole number.`,
    `Order sizes use increments of ${sizeStep} ${base}.`,
    minOrder && minimum(venue, label, minOrder),
  ]
    .filter(Boolean)
    .join(' ')
}

export function aboutText(about: AboutMarket): AboutText {
  const { venue, base, network, label, host, rules, sendsOrders } = about
  const data =
    network === 'mainnet' ? `Live ${label} market data.` : `Data from ${label}'s testnet, not the real market.`
  const orders = sendsOrders ? 'Orders are signed in your browser.' : `${label} is read-only in Tape.`
  return {
    market: [CONTRACT[venue](rules?.symbol ?? base, base), rules && orderRules(about, rules)].filter(Boolean).join(' '),
    feed: FEED[venue](host),
    live: `${data} ${orders}`,
  }
}
