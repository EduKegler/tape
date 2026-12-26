import { VENUE_IDS } from '@tape/core/ids'
import type { Base, Network, VenueId } from '@tape/core/ids'
import { recordedRules } from '@tape/venues/rules'
import type { MarketRules } from '@tape/venues/rules'

type AboutMarket = {
  readonly venue: VenueId
  readonly base: Base
  readonly network: Network
  readonly labels: Readonly<Record<VenueId, string>>
  readonly host: string
  readonly rules: MarketRules | null
  readonly sendsOrders: boolean
}

type AboutText = { readonly market: string; readonly feed: string; readonly live: string }

const CONTRACT: Record<VenueId, (symbol: string, base: Base) => string> = {
  binance: (symbol, base) => `${symbol} is a spot pair, ${base} itself against USDT, so it has no funding rate.`,
  hyperliquid: (symbol) => `${symbol} is a perpetual on Hyperliquid L1, quoted in USDC.`,
  dydx: (symbol) => `${symbol} is a perpetual on dYdX Chain, quoted in USD. The index price is dYdX's oracle price.`,
  orderly: (symbol) =>
    `${symbol} is a perpetual on Orderly Network, quoted in USDC. The header turns its funding into an hourly rate.`,
}

const FEED: Record<VenueId, (host: string) => string> = {
  binance: (host) =>
    `The book is a snapshot of up to 1,000 levels a side plus the numbered changes ${host} sends every 100 ms. If a number is missing, Tape loads a new snapshot. The depth chart adds up the best 400 a side.`,
  hyperliquid: (host) =>
    `Tape follows two books from ${host}: 20 levels a side about every 5 seconds, and the top 5 about twice a second. It lays the fast one over the slow one, so the depth chart stops near 20.`,
  dydx: (host) =>
    `The public indexer at ${host} sends a book snapshot first, then only the levels that change. Changes carry no sequence number, so when a new level crosses an old one, Tape drops the old one.`,
  orderly: (host) =>
    `Every book message from ${host} is the whole book, so there are no changes to piece together. Public trades come without an id, so Tape tells them apart by time, price, size and side.`,
}

const list = new Intl.ListFormat('en')

function sizeElsewhere({ venue, base, labels, network }: AboutMarket, sizeStep: string): string {
  if (network !== 'mainnet') return ''
  const venuesByStep = new Map<string, string[]>()
  for (const other of VENUE_IDS) {
    const step = other === venue ? undefined : recordedRules(other, base)?.sizeStep
    if (step) venuesByStep.set(step, [...(venuesByStep.get(step) ?? []), labels[other]])
  }
  const same = venuesByStep.get(sizeStep)
  venuesByStep.delete(sizeStep)
  const different = [...venuesByStep].map(([step, venues]) => `${step} on ${list.format(venues)}`)
  return `${same ? `, as on ${list.format(same)}` : ''}${different.length ? `, against ${different.join(', ')}` : ''}`
}

function steps(about: AboutMarket, { price, sizeStep, minOrder }: MarketRules): string {
  const sizes = `${sizeStep} ${about.base}${sizeElsewhere(about, sizeStep)}`
  const moves =
    'step' in price
      ? `Prices step by ${price.step}, sizes by ${sizes}.`
      : `Prices take at most 5 significant figures and ${price.decimals} decimal${price.decimals === 1 ? '' : 's'}, or any whole number. Sizes step by ${sizes}.`
  return minOrder ? `${moves} Minimum order: ${minOrder} USDC.` : moves
}

export function aboutText(about: AboutMarket): AboutText {
  const { venue, base, network, labels, host, rules, sendsOrders } = about
  const label = labels[venue]
  const prices =
    network === 'mainnet' ? 'Live data, nothing simulated.' : `Data from ${label}'s testnet, not the real market.`
  const orders = sendsOrders ? 'Orders are signed in your browser.' : `Tape only reads ${label} and sends it no orders.`
  return {
    market: [CONTRACT[venue](rules?.symbol ?? base, base), rules && steps(about, rules)].filter(Boolean).join(' '),
    feed: FEED[venue](host),
    live: `${prices} ${orders}`,
  }
}
