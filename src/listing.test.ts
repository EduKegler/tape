import { describe, expect, it } from 'vitest'
import { PINNED_BASES, VENUE_IDS } from '@tape/core/ids'
import { createListing } from './listing'

const NONE = { binance: [], hyperliquid: [], dydx: [], orderly: [] }
const listing = createListing({
  ...NONE,
  binance: ['1000SATS', '币安人生'],
  hyperliquid: ['DOGE', 'kPEPE', 'xyz:TSLA', 'Abc', 'aBC'],
})
const PASS = { kind: 'pass' }
const UNLISTED = { kind: 'unlisted' }

describe('createListing', () => {
  it('passes BTC, ETH and SOL on every venue when the file names no market at all', () => {
    const empty = createListing(NONE)
    for (const venue of VENUE_IDS) for (const base of PINNED_BASES) expect(empty(`/${venue}/${base}`)).toEqual(PASS)
    expect(empty('/dydx/btc')).toEqual({ kind: 'move', to: '/dydx/BTC' })
    expect(empty('/dydx/DOGE')).toEqual(UNLISTED)
  })

  it.each([
    '/hyperliquid/DOGE',
    '/hyperliquid/kPEPE',
    '/hyperliquid/xyz:TSLA',
    '/hyperliquid/xyz%3ATSLA',
    '/binance/1000SATS',
    '/binance/%E5%B8%81%E5%AE%89%E4%BA%BA%E7%94%9F',
  ])('passes %s, which its venue lists', (path) => {
    expect(listing(path)).toEqual(PASS)
  })

  it.each(['/hyperliquid/NAOEXISTE', '/binance/DOGE', '/binance/BTCUSDT', '/dydx/BTC-USD', '/hyperliquid/nope:TSLA'])(
    'reads %s as unlisted',
    (path) => {
      expect(listing(path)).toEqual(UNLISTED)
    },
  )

  it('moves a name in the wrong letter case to the one name it matches', () => {
    expect(listing('/hyperliquid/btc')).toEqual({ kind: 'move', to: '/hyperliquid/BTC' })
    expect(listing('/hyperliquid/KPEPE')).toEqual({ kind: 'move', to: '/hyperliquid/kPEPE' })
    expect(listing('/hyperliquid/XYZ%3Atsla')).toEqual({ kind: 'move', to: '/hyperliquid/xyz:TSLA' })
  })

  it('guesses nothing when two names differ only in letter case', () => {
    expect(listing('/hyperliquid/ABC')).toEqual(UNLISTED)
    expect(listing('/hyperliquid/Abc')).toEqual(PASS)
  })

  it.each([
    '/',
    '/terms',
    '/history',
    '/r1',
    '/kraken/BTC',
    '/hyperliquid',
    '/hyperliquid/a%20b',
    '/hyperliquid/%E0',
    '/hyperliquid/BTC/x',
    '/assets/none.js',
  ])('leaves %s to the router', (path) => {
    expect(listing(path)).toEqual(PASS)
  })
})
