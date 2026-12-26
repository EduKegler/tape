import { expect, openMarket, test } from './fixtures'

test('robots.txt names the sitemap, which lists the pinned markets of each venue', async ({ request, baseURL }) => {
  const robots = await request.get('/robots.txt')
  expect(await robots.text()).toContain(`Sitemap: ${baseURL}/sitemap.xml`)

  const sitemap = await request.get('/sitemap.xml')
  expect(sitemap.headers()['content-type']).toContain('application/xml')
  const body = await sitemap.text()
  expect(body).toContain(`<loc>${baseURL}/hyperliquid/BTC</loc>`)
  expect(body).toContain(`<loc>${baseURL}/orderly/SOL</loc>`)
})

test('a market page names its market in an H1 and describes it, with nothing asking engines to skip it', async ({
  page,
}) => {
  await openMarket(page, '/dydx/BTC?interval=1m')
  await expect(page.getByRole('heading', { level: 1, name: 'BTC order book on dYdX' })).toBeAttached()
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    'Live BTC perp order book on dYdX, with trades, depth and candles. Compare the best bid and ask across venues.',
  )
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    'content',
    'BTC on dYdX · Live order book · Tape',
  )
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0)
})

test('each sitemap URL answers itself, and the default interval redirects to it', async ({ request, baseURL }) => {
  const market = await request.get('/hyperliquid/BTC', { maxRedirects: 0 })
  expect(market.status()).toBe(200)

  const withDefault = await request.get('/hyperliquid/BTC?interval=1m', { maxRedirects: 0 })
  expect(withDefault.status()).toBe(307)
  const target = new URL(withDefault.headers().location ?? '', baseURL)
  expect(`${target.pathname}${target.search}`).toBe('/hyperliquid/BTC')
})

test('a trailing slash redirects for good and keeps the query, while the root still redirects for now', async ({
  request,
  baseURL,
}) => {
  const answer = async (path: string) => {
    const response = await request.get(path, { maxRedirects: 0 })
    const target = new URL(response.headers().location ?? '', baseURL)
    return [response.status(), target.href.replace(`${baseURL}`, '')]
  }
  expect(await answer('/binance/BTC/')).toEqual([308, '/binance/BTC'])
  expect(await answer('/binance/BTC/?interval=5m&utm_source=a%20b')).toEqual([
    308,
    '/binance/BTC?interval=5m&utm_source=a%20b',
  ])
  expect(await answer('/terms/')).toEqual([308, '/terms'])
  expect(await answer('/history/?venue=dydx')).toEqual([308, '/history?venue=dydx'])

  expect(await answer('/')).toEqual([307, '/hyperliquid/BTC'])
  expect(await answer('/history')).toEqual([307, '/history?venue=all&kind=all&totals=venue'])
})

test('the server sends each market what is its own, before any script runs', async ({ request }) => {
  const read = async (path: string) => (await request.get(path)).text()
  const dydx = await read('/dydx/ETH')
  expect(dydx).toContain('About ETH on dYdX')
  expect(dydx).toContain('ETH-USD is a perpetual on dYdX Chain, quoted in USD.')
  expect(dydx).toContain('The tick size is 0.1. Order sizes use increments of 0.001 ETH.')
  const binance = await read('/binance/BTC')
  expect(binance).toContain('spot pair, so it has no funding rate.')
  expect(binance).toContain('The tick size is 0.01. Order sizes use increments of 0.00001 BTC.')
  expect(binance).toContain('Live BTC spot order book on Binance')
  expect(binance).not.toContain('perpetual')
})

test('at 1280×800 the About card shows all of its text and links', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  for (const venue of ['binance', 'hyperliquid', 'dydx', 'orderly']) {
    await openMarket(page, `/${venue}/BTC?interval=1m`)
    const about = page.locator('section').filter({ has: page.getByRole('heading', { name: /^About BTC on / }) })
    await expect(about.getByRole('link')).toHaveCount(6)
    for (const link of await about.getByRole('link').all()) await expect(link).toBeInViewport({ ratio: 0.95 })
    expect(
      await about
        .getByRole('link')
        .evaluateAll((links) => links.every((link) => link.scrollHeight <= link.clientHeight)),
    ).toBe(true)
    expect(
      await about.evaluate((card) =>
        [...card.querySelectorAll('p')].every(
          (paragraph) => paragraph.getBoundingClientRect().bottom <= card.getBoundingClientRect().bottom,
        ),
      ),
    ).toBe(true)
  }
})

test('history asks engines to skip it', async ({ page }) => {
  await page.goto('/history')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
})

test('the terms describe themselves', async ({ page }) => {
  await page.goto('/terms')
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0)
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Terms · Tape')
})
