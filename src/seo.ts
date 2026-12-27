import { PINNED_BASES, VENUE_IDS } from '@tape/core/ids'
import type { Base, Network, VenueId } from '@tape/core/ids'

type Tag = Readonly<Record<string, string>>

export const SITE_DESCRIPTION =
  'One live order book at a time from Binance, Hyperliquid, dYdX or Orderly, with the best bid and ask of all four. Orders are signed in your browser.'

const marketPath = (venue: VenueId, base: Base): string => `/${venue}/${base}`

type SitemapEntry = { readonly path: string; readonly lastmod: string }

/**
 * The day the text a visitor reads on the page last changed: its title, headings, description and, on a market page, the
 * About card. Update it with the text. Prices and styles do not count, and search engines ignore dates that are wrong.
 */
const HOME_TEXT_CHANGED = '2026-12-27'
const MARKET_TEXT_CHANGED = '2026-12-26'

export const SITEMAP: readonly SitemapEntry[] = [
  { path: '/', lastmod: HOME_TEXT_CHANGED },
  ...VENUE_IDS.flatMap((venue) =>
    PINNED_BASES.map((base) => ({ path: marketPath(venue, base), lastmod: MARKET_TEXT_CHANGED })),
  ),
]

type MarketPage = {
  readonly venue: VenueId
  readonly venueLabel: string
  readonly base: Base
  readonly network: Network
  readonly site: string | undefined
  readonly listed: boolean
}

type Page = {
  readonly title: string
  readonly description: string
  readonly path: string
  readonly network: Network
  readonly site: string | undefined
  /** Whether a shared link shows the picture. It needs the site's full address. */
  readonly picture?: boolean
}

const titled = (name: string, network: Network): string => `${name} · Tape${network === 'testnet' ? ' testnet' : ''}`

const pictureTags = (site: string): Tag[] => [
  { property: 'og:image', content: new URL('/share.jpg', site).href },
  { property: 'og:image:width', content: '1200' },
  { property: 'og:image:height', content: '630' },
  { property: 'og:image:alt', content: 'Four rings of order book bars, one per venue' },
  { name: 'twitter:card', content: 'summary_large_image' },
]

function pageHead({ title, description, path, network, site, picture = false }: Page) {
  const url = site ? new URL(path, site).href : undefined
  const meta: Tag[] = [
    { title },
    { name: 'description', content: description },
    { property: 'og:type', content: 'website' },
    { property: 'og:site_name', content: 'Tape' },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    ...(url ? [{ property: 'og:url', content: url }] : []),
    ...(picture && site ? pictureTags(site) : [{ name: 'twitter:card', content: 'summary' }]),
    ...(network === 'testnet' ? [{ name: 'robots', content: 'noindex' }] : []),
  ]
  const links: Tag[] = url ? [{ rel: 'canonical', href: url }] : []
  return { meta, links }
}

/** The router writes this into the page as it is, so a `<` in a value could close the script tag. */
const structuredData = (data: object) => [
  { type: 'application/ld+json', children: JSON.stringify(data).replaceAll('<', String.raw`\u003c`) },
]

/** The words of a market page's H1, which its structured data repeats. */
export const marketHeading = (base: Base, venueLabel: string): string => `${base} order book on ${venueLabel}`

const breadcrumb = (site: string, path: string, name: string) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Tape', item: new URL('/', site).href },
    { '@type': 'ListItem', position: 2, name, item: new URL(path, site).href },
  ],
})

/** Only the market pages in the sitemap have structured data. It needs the site's full address. */
export function marketHead({ venue, venueLabel, base, network, site, listed }: MarketPage) {
  const path = marketPath(venue, base)
  const { meta, links } = pageHead({
    title: titled(`${base} on ${venueLabel} · ${listed ? 'Live order book' : 'Not shown'}`, network),
    description: `Live ${base} ${venue === 'binance' ? 'spot' : 'perp'} order book on ${venueLabel}, with trades, depth and candles. Compare the best bid and ask across venues.`,
    path,
    network,
    site,
    picture: true,
  })
  if (!site || !listed || !SITEMAP.some((entry) => entry.path === path)) return { meta, links }
  return { meta, links, scripts: structuredData(breadcrumb(site, path, marketHeading(base, venueLabel))) }
}

export function termsHead(network: Network, site: string | undefined) {
  return pageHead({
    title: titled('Terms', network),
    description:
      "Tape doesn't hold your funds. Read about fees on Hyperliquid orders and where you can't trade perps through Tape.",
    path: '/terms',
    network,
    site,
  })
}

/** The home page's structured data needs the site's full address. */
export function homeHead(network: Network, site: string | undefined, tradesOn: string) {
  const { meta, links } = pageHead({
    title: titled('Live BTC order book: compare prices on 4 exchanges', network),
    description: `Compare BTC, ETH and SOL on Binance, Hyperliquid, dYdX and Orderly, live. Open one order book at a time. Trade on ${tradesOn} with orders signed in your browser.`,
    path: '/',
    network,
    site,
    picture: true,
  })
  if (!site) return { meta, links }
  const webSite = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Tape',
    url: new URL('/', site).href,
  }
  return { meta, links, scripts: structuredData(webSite) }
}

export function historyHead(network: Network) {
  return { meta: [{ title: titled('History', network) }, { name: 'robots', content: 'noindex' }] }
}

export function notFoundHead(network: Network) {
  return { meta: [{ title: titled('Page not found', network) }] }
}

export function sitemap(origin: string, entries: readonly SitemapEntry[]): string {
  const urls = entries.map(
    ({ path, lastmod }) => `  <url><loc>${new URL(path, origin).href}</loc><lastmod>${lastmod}</lastmod></url>`,
  )
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

export function robots(origin: string, network: Network): string {
  const lines = ['User-agent: *', 'Allow: /']
  if (network === 'mainnet') lines.push('', `Sitemap: ${new URL('/sitemap.xml', origin).href}`)
  return `${lines.join('\n')}\n`
}
