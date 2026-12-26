import { describe, expect, it } from 'vitest'
import { toBase } from '@tape/core/ids'
import type { Network, VenueId } from '@tape/core/ids'
import { recordedRules } from '@tape/venues/rules'
import { aboutText } from './about-text'

const about = (venue: VenueId, name: string, options: { network?: Network; sendsOrders?: boolean } = {}) => {
  const base = toBase(name)
  return aboutText({
    venue,
    base,
    network: options.network ?? 'mainnet',
    labels: { binance: 'Binance', hyperliquid: 'Hyperliquid', dydx: 'dYdX', orderly: 'Orderly' },
    host: 'feed.example',
    rules: recordedRules(venue, base),
    sendsOrders: options.sendsOrders ?? false,
  })
}

describe('about text', () => {
  it('sets the size step beside the other venues, grouping the ones that share a step', () => {
    expect(about('dydx', 'ETH').market).toContain(
      'Prices step by 0.1, sizes by 0.001 ETH, against 0.0001 on Binance, Hyperliquid, and Orderly.',
    )
    expect(about('binance', 'SOL').market).toContain(
      'sizes by 0.001 SOL, against 0.01 on Hyperliquid and Orderly, 0.1 on dYdX.',
    )
    expect(about('orderly', 'BTC').market).toContain(
      'sizes by 0.00001 BTC, as on Binance and Hyperliquid, against 0.0001 on dYdX. Minimum order: 10 USDC.',
    )
  })

  it("states Hyperliquid's price rule, which has no fixed step", () => {
    expect(about('hyperliquid', 'BTC').market).toContain('5 significant figures and 1 decimal, or any whole number.')
    expect(about('hyperliquid', 'SOL').market).toContain('5 significant figures and 4 decimals, or any whole number.')
  })

  it('leaves the rules out for a market whose rules are not known yet', () => {
    expect(about('hyperliquid', 'HYPE').market).toBe('HYPE is a perpetual on Hyperliquid L1, quoted in USDC.')
  })

  it('says whether this build sends orders, and never calls a testnet live', () => {
    expect(about('dydx', 'BTC').live).toBe('Live data, nothing simulated. Tape only reads dYdX and sends it no orders.')
    expect(about('dydx', 'BTC', { network: 'testnet', sendsOrders: true }).live).toBe(
      "Data from dYdX's testnet, not the real market. Orders are signed in your browser.",
    )
  })
})
