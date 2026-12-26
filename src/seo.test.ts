import { describe, expect, it } from 'vitest'
import { toBase } from '@tape/core/ids'
import { SITEMAP_PATHS, historyHead, landingHead, marketHead, notFoundHead, robots, sitemap, termsHead } from './seo'

const btc = { venue: 'hyperliquid', venueLabel: 'Hyperliquid', base: toBase('BTC'), listed: true } as const

describe('marketHead', () => {
  it('names the market and the venue, and points the canonical and og:url at the path without search params', () => {
    expect(marketHead({ ...btc, network: 'mainnet', site: 'https://tape.example' })).toEqual({
      meta: [
        { title: 'BTC on Hyperliquid · Live order book · Tape' },
        {
          name: 'description',
          content:
            'Live BTC perp order book on Hyperliquid, with trades, depth and candles. Compare the best bid and ask across venues.',
        },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'Tape' },
        { property: 'og:title', content: 'BTC on Hyperliquid · Live order book · Tape' },
        {
          property: 'og:description',
          content:
            'Live BTC perp order book on Hyperliquid, with trades, depth and candles. Compare the best bid and ask across venues.',
        },
        { property: 'og:url', content: 'https://tape.example/hyperliquid/BTC' },
        { name: 'twitter:card', content: 'summary' },
      ],
      links: [{ rel: 'canonical', href: 'https://tape.example/hyperliquid/BTC' }],
    })
  })

  it('leaves out the canonical and og:url when the build names no site', () => {
    const head = marketHead({ ...btc, network: 'mainnet', site: undefined })
    expect(head.links).toEqual([])
    expect(head.meta).not.toContainEqual(expect.objectContaining({ property: 'og:url' }))
  })

  it('asks search engines not to index a testnet page and says testnet in its title', () => {
    const head = marketHead({ ...btc, network: 'testnet', site: 'https://testnet.tape.example' })
    expect(head.meta).toContainEqual({ name: 'robots', content: 'noindex' })
    expect(head.meta).toContainEqual({ title: 'BTC on Hyperliquid · Live order book · Tape testnet' })
  })

  it('says in the title and og:title that Tape does not show a market the venue does not list', () => {
    const head = marketHead({ ...btc, listed: false, network: 'mainnet', site: undefined })
    expect(head.meta).toContainEqual({ title: 'BTC on Hyperliquid · Not shown · Tape' })
    expect(head.meta).toContainEqual({ property: 'og:title', content: 'BTC on Hyperliquid · Not shown · Tape' })
  })

  it('lets a mainnet page be indexed', () => {
    expect(marketHead({ ...btc, network: 'mainnet', site: undefined }).meta).not.toContainEqual(
      expect.objectContaining({ name: 'robots' }),
    )
  })
})

describe('landingHead', () => {
  it.each(['mainnet', 'testnet'] as const)('asks engines once to skip the page on %s', (network) => {
    const { meta, links } = landingHead(network, 'https://tape.example', 'Hyperliquid')
    expect(meta.filter((tag) => tag.name === 'robots')).toEqual([{ name: 'robots', content: 'noindex' }])
    expect(links).toEqual([{ rel: 'canonical', href: 'https://tape.example/landing' }])
  })
})

describe('termsHead', () => {
  it('points the canonical and og:url at the terms, with a description of its own', () => {
    const head = termsHead('mainnet', 'https://tape.example')
    const description =
      "Tape doesn't hold your funds. Read about fees on Hyperliquid orders and where you can't trade perps through Tape."
    expect(head.links).toEqual([{ rel: 'canonical', href: 'https://tape.example/terms' }])
    expect(head.meta).toEqual([
      { title: 'Terms · Tape' },
      { name: 'description', content: description },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'Tape' },
      { property: 'og:title', content: 'Terms · Tape' },
      { property: 'og:description', content: description },
      { property: 'og:url', content: 'https://tape.example/terms' },
      { name: 'twitter:card', content: 'summary' },
    ])
  })
})

describe('historyHead', () => {
  it('asks search engines not to index it on either network', () => {
    expect(historyHead('mainnet').meta).toEqual([{ title: 'History · Tape' }, { name: 'robots', content: 'noindex' }])
    expect(historyHead('testnet').meta).toEqual([
      { title: 'History · Tape testnet' },
      { name: 'robots', content: 'noindex' },
    ])
  })
})

describe('notFoundHead', () => {
  it('says testnet in the title only on testnet', () => {
    expect(notFoundHead('mainnet').meta).toEqual([{ title: 'Page not found · Tape' }])
    expect(notFoundHead('testnet').meta).toEqual([{ title: 'Page not found · Tape testnet' }])
  })
})

describe('sitemap', () => {
  it('lists each path as an absolute URL on the origin it was asked from', () => {
    expect(sitemap('https://tape.example', ['/hyperliquid/BTC', '/dydx/ETH'])).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        '  <url><loc>https://tape.example/hyperliquid/BTC</loc></url>',
        '  <url><loc>https://tape.example/dydx/ETH</loc></url>',
        '</urlset>',
        '',
      ].join('\n'),
    )
  })

  it('points at BTC, ETH and SOL on each of the four venues', () => {
    expect(SITEMAP_PATHS).toEqual([
      '/binance/BTC',
      '/binance/ETH',
      '/binance/SOL',
      '/hyperliquid/BTC',
      '/hyperliquid/ETH',
      '/hyperliquid/SOL',
      '/dydx/BTC',
      '/dydx/ETH',
      '/dydx/SOL',
      '/orderly/BTC',
      '/orderly/ETH',
      '/orderly/SOL',
    ])
  })
})

describe('robots', () => {
  it('allows every crawler and names the sitemap on mainnet', () => {
    expect(robots('https://tape.example', 'mainnet')).toBe(
      'User-agent: *\nAllow: /\n\nSitemap: https://tape.example/sitemap.xml\n',
    )
  })

  it('names no sitemap on testnet', () => {
    expect(robots('https://testnet.tape.example', 'testnet')).toBe('User-agent: *\nAllow: /\n')
  })
})
