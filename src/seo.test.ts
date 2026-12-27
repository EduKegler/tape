import { describe, expect, it } from 'vitest'
import { toBase } from '@tape/core/ids'
import { SITEMAP, historyHead, homeHead, marketHead, notFoundHead, robots, sitemap, termsHead } from './seo'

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
        { property: 'og:image', content: 'https://tape.example/share.jpg' },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { property: 'og:image:alt', content: 'Four rings of order book bars, one per venue' },
        { name: 'twitter:card', content: 'summary_large_image' },
      ],
      links: [{ rel: 'canonical', href: 'https://tape.example/hyperliquid/BTC' }],
      scripts: [
        {
          type: 'application/ld+json',
          children:
            '{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Tape","item":"https://tape.example/"},{"@type":"ListItem","position":2,"name":"BTC order book on Hyperliquid","item":"https://tape.example/hyperliquid/BTC"}]}',
        },
      ],
    })
  })

  it('gives structured data only to a market in the sitemap that the venue lists, on a build that names its site', () => {
    const page = { ...btc, network: 'mainnet', site: 'https://tape.example' } as const
    expect(marketHead(page)).toHaveProperty('scripts')
    expect(marketHead({ ...page, base: toBase('DOGE') })).not.toHaveProperty('scripts')
    expect(marketHead({ ...page, listed: false })).not.toHaveProperty('scripts')
    expect(marketHead({ ...page, site: undefined })).not.toHaveProperty('scripts')
  })

  it('writes a "<" in its structured data so that it cannot close the script tag', () => {
    const head = marketHead({ ...btc, venueLabel: '</script>', network: 'mainnet', site: 'https://tape.example' })
    const text = head.scripts?.[0]?.children ?? ''
    expect(text).not.toContain('<')
    expect(JSON.parse(text)).toHaveProperty('itemListElement.1.name', 'BTC order book on </script>')
  })

  it('leaves out the canonical, og:url and the picture when the build names no site', () => {
    const head = marketHead({ ...btc, network: 'mainnet', site: undefined })
    expect(head.links).toEqual([])
    expect(head.meta).not.toContainEqual(expect.objectContaining({ property: 'og:url' }))
    expect(head.meta).not.toContainEqual(expect.objectContaining({ property: 'og:image' }))
    expect(head.meta).toContainEqual({ name: 'twitter:card', content: 'summary' })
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

describe('homeHead', () => {
  it('points at the root, with a sharing picture and the name of the site', () => {
    const { meta, links, scripts } = homeHead('mainnet', 'https://tape.example', 'Hyperliquid')
    const description =
      'Compare BTC, ETH and SOL on Binance, Hyperliquid, dYdX and Orderly, live. Open one order book at a time. Trade on Hyperliquid with orders signed in your browser.'
    expect(links).toEqual([{ rel: 'canonical', href: 'https://tape.example/' }])
    expect(meta).toEqual([
      { title: 'Live BTC order book: compare prices on 4 exchanges · Tape' },
      { name: 'description', content: description },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'Tape' },
      { property: 'og:title', content: 'Live BTC order book: compare prices on 4 exchanges · Tape' },
      { property: 'og:description', content: description },
      { property: 'og:url', content: 'https://tape.example/' },
      { property: 'og:image', content: 'https://tape.example/share.jpg' },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: 'Four rings of order book bars, one per venue' },
      { name: 'twitter:card', content: 'summary_large_image' },
    ])
    expect(scripts).toEqual([
      {
        type: 'application/ld+json',
        children: '{"@context":"https://schema.org","@type":"WebSite","name":"Tape","url":"https://tape.example/"}',
      },
    ])
  })

  it('leaves out what needs an address when the build names no site', () => {
    const { meta, links, scripts } = homeHead('mainnet', undefined, 'Hyperliquid')
    expect(links).toEqual([])
    expect(scripts).toBeUndefined()
    expect(meta.filter((tag) => tag.property?.startsWith('og:image'))).toEqual([])
    expect(meta).toContainEqual({ name: 'twitter:card', content: 'summary' })
  })

  it('asks engines to skip a testnet home page', () => {
    expect(homeHead('testnet', 'https://tape.example', 'Hyperliquid').meta).toContainEqual({
      name: 'robots',
      content: 'noindex',
    })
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
  it('lists each path as an absolute URL on the origin it was asked from, with the day its text last changed', () => {
    expect(
      sitemap('https://tape.example', [
        { path: '/', lastmod: '2026-01-02' },
        { path: '/dydx/ETH', lastmod: '2026-03-04' },
      ]),
    ).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        '  <url><loc>https://tape.example/</loc><lastmod>2026-01-02</lastmod></url>',
        '  <url><loc>https://tape.example/dydx/ETH</loc><lastmod>2026-03-04</lastmod></url>',
        '</urlset>',
        '',
      ].join('\n'),
    )
  })

  it('points at the home page, then at BTC, ETH and SOL on each of the four venues', () => {
    expect(SITEMAP.map(({ path }) => path)).toEqual([
      '/',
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

describe('SITEMAP', () => {
  it('dates every page with a real day that is not in the future', () => {
    for (const { lastmod } of SITEMAP) {
      expect(new Date(lastmod).toISOString().slice(0, 10)).toBe(lastmod)
      expect(Date.parse(lastmod)).toBeLessThanOrEqual(Date.now())
    }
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
