import { expect, openMarket, test } from './fixtures'

test('testnet asks engines not to index its pages and serves no sitemap or llms.txt', async ({ page, request }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')

  expect(await (await request.get('/robots.txt')).text()).not.toContain('Sitemap:')
  expect((await request.get('/sitemap.xml')).status()).toBe(404)
  expect((await request.get('/llms.txt')).status()).toBe(404)
})

test('the testnet root redirects to Hyperliquid BTC and keeps the UTM tags', async ({ request, baseURL }) => {
  const answer = await request.get('/?utm_source=reddit&ref=abc', { maxRedirects: 0 })
  expect(answer.status()).toBe(307)
  const target = new URL(answer.headers().location ?? '', baseURL)
  expect(`${target.pathname}${target.search}`).toBe('/hyperliquid/BTC?utm_source=reddit')
  const old = await request.get('/landing')
  expect(new URL(old.url()).pathname).toBe('/hyperliquid/BTC')
  expect(await old.text()).toContain('content="noindex"')
})
