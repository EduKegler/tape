import { TEST_SITE as SITE } from './builds'
import { expect, openMarket, panel, test } from './fixtures'

test('robots.txt names the sitemap, which lists the home page and the pinned markets of each venue', async ({
  request,
  baseURL,
}) => {
  const robots = await request.get('/robots.txt')
  expect(await robots.text()).toContain(`Sitemap: ${baseURL}/sitemap.xml`)

  const sitemap = await request.get('/sitemap.xml')
  expect(sitemap.headers()['content-type']).toContain('application/xml')
  const body = await sitemap.text()
  const listed = Array.from(body.matchAll(/<loc>(.*?)<\/loc>/g), ([, address]) => address)
  expect(listed).toHaveLength(13)
  expect(listed[0]).toBe(`${baseURL}/`)
  expect(listed).toContain(`${baseURL}/hyperliquid/BTC`)
  expect(listed).toContain(`${baseURL}/orderly/SOL`)
  expect(body.match(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod><\/url>/g)).toHaveLength(13)
  expect(body).not.toContain('landing')
})

test('llms.txt is plain text whose links to Tape all answer, and robots.txt and the sitemap leave it out', async ({
  request,
}) => {
  const answer = await request.get('/llms.txt', { maxRedirects: 0 })
  expect(answer.status()).toBe(200)
  expect(answer.headers()['content-type']).toBe('text/plain; charset=utf-8')
  const text = await answer.text()
  expect(text).toMatch(/^# Tape\n\n> /)
  const paths = Array.from(text.matchAll(/\(https:\/\/tape\.kegler\.dev(\/[^)]*)\)/g), ([, path = '']) => path)
  expect(paths).toHaveLength(6)
  for (const path of paths) expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(200)
  for (const path of ['/robots.txt', '/sitemap.xml'])
    expect(await (await request.get(path)).text(), path).not.toContain('llms')
})

test('the home page can be indexed, points at itself and has a picture to share', async ({ page, request }) => {
  const answer = await request.get('/', { maxRedirects: 0 })
  expect(answer.status()).toBe(200)
  expect(answer.headers()).not.toHaveProperty('x-robots-tag')

  const refused: string[] = []
  page.on('console', (line) => line.text().includes('Content Security Policy') && refused.push(line.text()))
  await page.goto('/')
  const tag = (name: string) => page.locator(`meta[property="${name}"], meta[name="${name}"]`)
  await expect(tag('robots')).toHaveCount(0)
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE}/`)
  await expect(tag('og:url')).toHaveAttribute('content', `${SITE}/`)
  await expect(tag('og:image')).toHaveAttribute('content', `${SITE}/share.jpg`)
  await expect(tag('og:image:width')).toHaveAttribute('content', '1200')
  await expect(tag('og:image:height')).toHaveAttribute('content', '630')
  await expect(tag('og:image:alt')).toHaveAttribute('content', 'Four rings of order book bars, one per venue')
  await expect(tag('twitter:card')).toHaveAttribute('content', 'summary_large_image')
  const data = await page.locator('script[type="application/ld+json"]').allTextContents()
  expect(data.map((text) => JSON.parse(text) as unknown)).toEqual([
    { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Tape', url: `${SITE}/` },
  ])
  expect(refused).toEqual([])

  const picture = await request.get('/share.jpg')
  expect(picture.headers()['content-type']).toBe('image/jpeg')
  expect((await picture.body()).length).toBeLessThan(300_000)
})

test('a market page of each venue shares the picture of the home page, and the terms have none', async ({
  request,
}) => {
  const read = async (path: string) => (await request.get(path)).text()
  for (const path of ['/binance/BTC', '/hyperliquid/ETH', '/dydx/SOL', '/orderly/BTC']) {
    const body = await read(path)
    expect(body, path).toContain(`<meta property="og:image" content="${SITE}/share.jpg"`)
    expect(body, path).toContain('content="summary_large_image"')
  }
  const terms = await read('/terms')
  expect(terms).toContain('content="summary"')
  expect(terms).not.toContain('og:image')
  expect(terms).not.toContain('ld+json')
})

test('each market page in the sitemap has a breadcrumb with the words of its H1, and other pages have none', async ({
  request,
  baseURL,
}) => {
  const read = async (path: string) => {
    const answer = await request.get(path)
    const body = await answer.text()
    return {
      nonce: /'nonce-([^']+)'/.exec(answer.headers()['content-security-policy'] ?? '')?.[1],
      heading: /<h1[^>]*>([^<]*)<\/h1>/.exec(body)?.[1],
      scripts: Array.from(body.matchAll(/<script([^>]*ld\+json[^>]*)>(.*?)<\/script>/g), ([, tag, text]) => ({
        tag,
        text,
      })),
    }
  }
  const sitemap = await (await request.get('/sitemap.xml')).text()
  const markets = Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g), ([, address = '']) =>
    address.replace(baseURL!, ''),
  ).filter((path) => path !== '/')
  expect(markets).toHaveLength(12)
  for (const path of markets) {
    const { nonce, heading, scripts } = await read(path)
    expect(heading, path).toMatch(/^(BTC|ETH|SOL) order book on \w+$/)
    expect(scripts, path).toHaveLength(1)
    expect(scripts[0]?.tag, path).toContain(`nonce="${nonce}"`)
    expect(JSON.parse(scripts[0]?.text ?? ''), path).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Tape', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: heading, item: `${SITE}${path}` },
      ],
    })
  }
  for (const path of ['/hyperliquid/DOGE', '/hyperliquid/NAOEXISTE', '/history', '/nothing/here'])
    expect((await read(path)).scripts, path).toEqual([])
})

test('changing the market in the header replaces the breadcrumb', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const pageNames = async () =>
    (await page.locator('script[type="application/ld+json"]').allTextContents()).map(
      (text) => (JSON.parse(text) as { itemListElement: { name: string }[] }).itemListElement[1]?.name,
    )
  expect(await pageNames()).toEqual(['BTC order book on Hyperliquid'])
  await page.getByRole('navigation', { name: 'Market' }).getByRole('link', { name: 'ETH', exact: true }).click()
  await expect.poll(pageNames).toEqual(['ETH order book on Hyperliquid'])
})

test('every page links the home-screen icon, and both icons that are not SVG are served', async ({ request }) => {
  for (const path of ['/', '/dydx/BTC', '/history', '/terms', '/nothing/here'])
    expect(await (await request.get(path)).text(), path).toContain(
      '<link rel="apple-touch-icon" href="/apple-touch-icon.png"',
    )

  const touch = await request.get('/apple-touch-icon.png')
  expect(touch.status()).toBe(200)
  expect(touch.headers()['content-type']).toBe('image/png')
  const icon = await request.get('/favicon.ico')
  expect(icon.status()).toBe(200)
  expect(icon.headers()['content-type']).toMatch(/^image\/(x-icon|vnd\.microsoft\.icon)$/)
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

test('every sitemap address answers 200, and so do markets outside it, with nothing asking engines to skip them', async ({
  request,
  baseURL,
}) => {
  const body = await (await request.get('/sitemap.xml')).text()
  const listed = Array.from(body.matchAll(/<loc>(.*?)<\/loc>/g), ([, address = '']) => address.replace(baseURL!, ''))
  expect(listed).toHaveLength(13)
  for (const path of [...listed, '/hyperliquid/DOGE', '/hyperliquid/kPEPE', '/hyperliquid/xyz:TSLA']) {
    const answer = await request.get(path, { maxRedirects: 0 })
    expect(answer.status(), path).toBe(200)
    expect(answer.headers(), path).not.toHaveProperty('x-robots-tag')
    expect(await answer.text(), path).not.toContain('noindex')
  }
})

test('a symbol the venue does not list answers 404 and asks engines to skip it', async ({ request }) => {
  for (const path of [
    '/binance/NAOEXISTE',
    '/hyperliquid/NAOEXISTE',
    '/dydx/NAOEXISTE',
    '/orderly/NAOEXISTE',
    '/dydx/BTC-USD',
  ]) {
    const answer = await request.get(path)
    expect(answer.status(), path).toBe(404)
    expect(answer.headers()['x-robots-tag'], path).toBe('noindex')
    expect(answer.headers()['content-security-policy'], path).toContain("script-src 'self' 'nonce-")
  }
})

test('a market listed after the names were recorded answers 404 and still opens in a browser', async ({ page }) => {
  // The replay lists PNUT, which Hyperliquid delisted before src/market-names.json was written.
  const answer = await page.goto('/hyperliquid/PNUT')
  expect(answer?.status()).toBe(404)
  await expect(page.getByText('Order sizes use increments of 0.1 PNUT.')).toBeVisible()
  await expect(panel(page, 'Order book')).toBeVisible()
  await expect(page).toHaveTitle('PNUT on Hyperliquid · Live order book · Tape')
})

test('a trailing slash, the old address of the home page and the wrong letter case redirect for good and keep the query, while history still redirects for now', async ({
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

  expect(await answer('/landing')).toEqual([308, '/'])
  expect(await answer('/landing?fps')).toEqual([308, '/?fps'])
  expect(await answer('/landing/?utm_source=a%20b')).toEqual([308, '/?utm_source=a%20b'])

  expect(await answer('/hyperliquid/btc?interval=5m&utm_source=a%20b')).toEqual([
    308,
    '/hyperliquid/BTC?interval=5m&utm_source=a%20b',
  ])
  expect(await answer('/orderly/btc')).toEqual([308, '/orderly/BTC'])
  expect(await answer('/hyperliquid/KPEPE')).toEqual([308, '/hyperliquid/kPEPE'])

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
