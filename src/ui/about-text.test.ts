import { describe, expect, it } from 'vitest'
import { toBase } from '@tape/core/ids'
import type { Network, VenueId } from '@tape/core/ids'
import { recordedRules } from '@tape/venues/rules'
import { aboutText } from './about-text'

const LABELS = { binance: 'Binance', hyperliquid: 'Hyperliquid', dydx: 'dYdX', orderly: 'Orderly' }

const about = (venue: VenueId, name: string, options: { network?: Network; sendsOrders?: boolean } = {}) => {
  const base = toBase(name)
  return aboutText({
    venue,
    base,
    network: options.network ?? 'mainnet',
    label: LABELS[venue],
    host: 'feed.example',
    rules: recordedRules(venue, base),
    sendsOrders: options.sendsOrders ?? false,
  })
}

describe('about text', () => {
  it("states the market's own tick and size increment, and the minimum its venue sets", () => {
    expect(about('dydx', 'ETH').market).toMatch(/The tick size is 0\.1\. Order sizes use increments of 0\.001 ETH\.$/)
    expect(about('orderly', 'BTC').market).toContain(
      'Order sizes use increments of 0.00001 BTC. Orderly lists a minimum order value of 10 USDC.',
    )
    expect(about('hyperliquid', 'BTC').market).toContain(
      'Orders that open, add to, or partially close a position must have a notional value of at least $10.',
    )
  })

  it('names USDC as the collateral on Hyperliquid, whose contracts are mostly priced in USDT', () => {
    expect(about('hyperliquid', 'ETH').market).toContain('ETH is a perpetual on Hyperliquid L1 with USDC collateral.')
    expect(about('hyperliquid', 'ETH').market).not.toContain('quoted in')
  })

  it("states Hyperliquid's price rule, which has no fixed step", () => {
    expect(about('hyperliquid', 'BTC').market).toContain('5 significant figures and 1 decimal, or any whole number.')
    expect(about('hyperliquid', 'SOL').market).toContain('5 significant figures and 4 decimals, or any whole number.')
  })

  it('leaves the rules out for a market whose rules are not known yet', () => {
    expect(about('hyperliquid', 'HYPE').market).toBe('HYPE is a perpetual on Hyperliquid L1 with USDC collateral.')
  })

  it('says whether this build sends orders, and never calls a testnet live', () => {
    expect(about('dydx', 'BTC').live).toBe('Live dYdX market data. dYdX is read-only in Tape.')
    expect(about('dydx', 'BTC', { network: 'testnet', sendsOrders: true }).live).toBe(
      "Data from dYdX's testnet, not the real market. Orders are signed in your browser.",
    )
  })
})
