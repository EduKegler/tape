import { readFileSync } from 'node:fs'
import type { Route } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import type { Network } from '@tape/core/ids'
import { expect, expectAccessible, openMarket, panel, rowPrices, settled, test } from './fixtures'

const TITLE_SUFFIX: Record<Network, string> = { mainnet: '', testnet: ' testnet' }
const BINANCE_YELLOW_AT_10_PERCENT_OVER_GRAPHITE = 'rgb(40, 36, 20)'
const DYDX_VIOLET_AT_10_PERCENT_OVER_GRAPHITE = 'rgb(27, 27, 44)'

test('the root opens Hyperliquid BTC on the 1m chart', { tag: '@each-network' }, async ({ page, network }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/hyperliquid\/BTC$/)
  await expect(page).toHaveTitle(`BTC on Hyperliquid · Live order book · Tape${TITLE_SUFFIX[network]}`)
})

test('the interval, venues table, market and venue move around and keep the search params', async ({
  page,
  network,
}) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m&group=1')

  const chart = panel(page, 'Chart')
  await chart.getByRole('radio', { name: '5m', exact: true }).click()
  await expect(page).toHaveURL(/[?&]interval=5m(&|$)/)
  await expect(chart.getByRole('radio', { name: '5m', exact: true })).toBeChecked()
  await expectAccessible(page)

  await panel(page, 'Venues').getByRole('row', { name: /^dYdX/ }).click()
  await expect(page).toHaveURL(/\/dydx\/BTC\?/)
  await expect(page).toHaveTitle(`BTC on dYdX · Live order book · Tape${TITLE_SUFFIX[network]}`)

  const market = page.getByRole('navigation', { name: 'Market' })
  await market.getByRole('link', { name: 'ETH', exact: true }).click()
  await expect(page).toHaveURL(/\/dydx\/ETH\?/)
  await expect(page).toHaveTitle(`ETH on dYdX · Live order book · Tape${TITLE_SUFFIX[network]}`)
  await expect(market.getByRole('link', { name: 'ETH', exact: true })).toHaveAttribute('aria-current', 'page')

  await page.getByRole('navigation', { name: 'Venue' }).getByRole('link', { name: 'Binance' }).click()
  await expect(page).toHaveURL(/\/binance\/ETH\?/)
  await expect(page).toHaveTitle(`ETH on Binance · Live order book · Tape${TITLE_SUFFIX[network]}`)

  const search = new URL(page.url()).searchParams
  expect(search.get('interval')).toBe('5m')
  expect(search.get('group')).toBe('1')
})

test('moving to another market announces the new page, and changing the interval does not', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const announcer = page.locator('[data-route-announcer]')
  await page.getByRole('navigation', { name: 'Market' }).getByRole('link', { name: 'ETH', exact: true }).click()
  await expect(page).toHaveTitle(/^ETH on Hyperliquid/)
  await expect(announcer).toHaveText(await page.title())
  const announced = await announcer.textContent()

  const chart = panel(page, 'Chart')
  await chart.getByRole('radio', { name: '5m', exact: true }).click()
  await expect(page).toHaveURL(/[?&]interval=5m(&|$)/)
  await settled(page)
  await expect(announcer).toHaveText(announced ?? '')

  await page.goto('/hyperliquid/ETH')
  await expect(page).toHaveTitle(/^ETH on Hyperliquid/)
  await settled(page)
  await expect(announcer).toHaveText('')
})

for (const path of ['/kraken/BTC', '/hyperliquid/a b', '/nope'])
  test(`${path} says the page is not found and leads back to trading`, async ({ page }) => {
    await page.goto(path)
    const main = page.getByRole('main')
    await expect(main.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
    await expect(page).toHaveTitle('Page not found · Tape')
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Terms' })).toBeVisible()
    const { violations } = await new AxeBuilder({ page })
      .withRules(['landmark-one-main', 'page-has-heading-one', 'region'])
      .analyze()
    expect(violations.map((violation) => violation.id)).toEqual([])
    await expectAccessible(page)
    await main.getByRole('link', { name: 'Back to trading' }).click()
    await expect(page).toHaveURL(/\/hyperliquid\/BTC$/)
  })

test('a market the venue does not list says Tape does not show it', async ({ page }) => {
  await page.goto('/hyperliquid/NOTAMARKET')
  await expect(page.getByRole('heading', { name: 'Tape does not show NOTAMARKET on Hyperliquid' })).toBeVisible()
  await expect(page).toHaveTitle('NOTAMARKET on Hyperliquid · Not shown · Tape')
  await expect(page.getByText('Hyperliquid does not list it, or Tape leaves it out.')).toBeVisible()
  await expect(panel(page, 'Order book')).toHaveCount(0)
  const footer = page.getByRole('contentinfo')
  await expect(footer.getByText('Sockets 0', { exact: true })).toBeVisible()
  await expect(footer.getByText(/Tape has no server in between\.$/)).toBeVisible()
  await expect(footer.getByText(/^Offline\./)).toHaveCount(0)
  await expectAccessible(page)
})

test('a market the venue lists but Tape leaves out never reads as unlisted', async ({ page }) => {
  await page.goto('/dydx/PEPE')
  await expect(page.getByRole('heading', { name: 'Tape does not show PEPE on dYdX' })).toBeVisible()
  await expect(page.getByText('dYdX does not list it, or Tape leaves it out.')).toBeVisible()
})

test('the page and the chart name the selected venue', async ({ page }) => {
  await openMarket(page, '/binance/BTC?interval=1m')
  const shell = page.locator('[data-venue]')
  const chart = panel(page, 'Chart')
  await expect(shell).toHaveCSS('background-color', BINANCE_YELLOW_AT_10_PERCENT_OVER_GRAPHITE)
  await expect(chart.getByText('BTC-USDT · Binance')).toBeVisible()

  await page.getByRole('navigation', { name: 'Venue' }).getByRole('link', { name: 'dYdX' }).click()
  await expect(shell).toHaveCSS('background-color', DYDX_VIOLET_AT_10_PERCENT_OVER_GRAPHITE)
  await expect(chart.getByText('BTC-USD · dYdX')).toBeVisible()
})

test('the venues table marks the venues where Tape does not show the market', async ({ page }) => {
  await page.goto('/hyperliquid/kPEPE')
  const venues = panel(page, 'Venues')
  for (const venue of ['Binance', 'dYdX', 'Orderly'])
    await expect(venues.getByRole('row', { name: new RegExp(`^${venue}`) })).toContainText('Not shown')
  await venues.getByRole('row', { name: /^Binance/ }).click()
  await expect(page).toHaveURL(/\/hyperliquid\/kPEPE/)
})

test('the header search opens a market picked with the pointer', async ({ page, network }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=5m')
  const search = page.getByRole('combobox', { name: 'Search markets' })
  await search.pressSequentially('eth')
  const eth = page.getByRole('listbox').getByRole('option', { name: 'ETH', exact: true })
  await expect(eth).toBeVisible()
  await settled(page)
  // Base UI 1.9.0 sets aria-hidden on the page outside an open combobox whose input sits outside its popup, without
  // inert (github.com/mui/base-ui/issues/6386). Tab closes the list before focus can land there.
  await expectAccessible(page, { waive: ['aria-hidden-focus'] })

  await eth.click()
  await expect(page).toHaveURL(/\/hyperliquid\/ETH\?interval=5m$/)
  await expect(page).toHaveTitle(`ETH on Hyperliquid · Live order book · Tape${TITLE_SUFFIX[network]}`)
  await expect(search).toHaveValue('')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await settled(page)
  await expectAccessible(page)
})

test('the header search filters markets as you type and opens one by keyboard', async ({ page, network }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=5m')
  const search = page.getByRole('combobox', { name: 'Search markets' })
  await search.pressSequentially('eth')
  const options = page.getByRole('listbox').getByRole('option')
  await expect(options.nth(0)).toHaveText('ETH')
  await expect(options.nth(1)).toHaveText('ETHFI')

  await search.press('ArrowDown')
  await search.press('Enter')
  await expect(page).toHaveURL(/\/hyperliquid\/ETHFI\?interval=5m$/)
  await expect(page).toHaveTitle(`ETHFI on Hyperliquid · Live order book · Tape${TITLE_SUFFIX[network]}`)
  await expect(search).toHaveValue('')
  await expectAccessible(page)

  await search.pressSequentially('zzzz')
  await expect(page.getByText('No market matches')).toBeVisible()
  await search.press('Escape')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(page).toHaveURL(/\/hyperliquid\/ETHFI\?interval=5m$/)
})

test('the search lists each dex once when two dexes share a full name', async ({ page }) => {
  const dexes = JSON.parse(
    readFileSync(new URL('../packages/venues/src/__fixtures__/hyperliquid.perpDexs.json', import.meta.url), 'utf8'),
  ) as ({ fullName: string } | null)[]
  await page.route('**/info', (route) =>
    route.request().postData()?.includes('"perpDexs"')
      ? route.fulfill({
          json: dexes.map((dex) => dex && { ...dex, fullName: 'Same' }),
          headers: { 'access-control-allow-origin': '*' },
        })
      : route.fallback(),
  )
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const search = page.getByRole('combobox', { name: 'Search markets' })
  await search.pressSequentially('t')
  await expect(page.getByRole('group', { name: 'Same' }).first()).toBeVisible()
  await search.pressSequentially('r')
  await expect(page.getByRole('option').first()).toContainText(/TR/i)
  const options = await page.getByRole('option').allInnerTexts()
  expect(options.every((option) => /TR/i.test(option))).toBe(true)
  expect(new Set(options).size).toBe(options.length)
  const dexesShown = new Set(options.map((option) => (option.includes(':') ? option.split(':')[0] : '')))
  await expect(page.getByRole('listbox').getByRole('group')).toHaveCount(dexesShown.size)
})

const failMarketList = (route: Route) =>
  route.request().postData()?.includes('"allPerpMetas"') ? route.fulfill({ status: 503, body: '' }) : route.fallback()

test('the search says when the market list fails and tries again when it opens', async ({ page }) => {
  await page.route('**/info', failMarketList)
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const search = page.getByRole('combobox', { name: 'Search markets' })
  await search.click()
  await expect(page.getByText('Could not load markets.')).toBeVisible()
  await page.unroute('**/info', failMarketList)
  await page.keyboard.press('Escape')
  await search.click()
  await expect(page.getByRole('option', { name: 'BTC', exact: true })).toBeVisible()
})

const failEthCandles = (route: Route) => {
  const body = route.request().postData() ?? ''
  return body.includes('"candleSnapshot"') && body.includes('"coin":"ETH"')
    ? route.fulfill({ status: 503, body: '', headers: { 'access-control-allow-origin': '*' } })
    : route.fallback()
}

test('the chart and the depth drop the old market while the new one has no history', async ({ page }) => {
  await page.route('**/info', failEthCandles)
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const chart = panel(page, 'Chart')
  await expect(chart.getByLabel('Latest candle')).toBeVisible()
  await expect(panel(page, 'Depth').getByText(/from mid$/)).toBeVisible()
  await page.getByRole('navigation', { name: 'Market' }).getByRole('link', { name: 'ETH', exact: true }).click()
  await expect(page).toHaveURL(/\/hyperliquid\/ETH$/)
  await expect(chart.getByText('Could not load history.')).toBeVisible()
  await expect(chart.getByLabel('Latest candle')).toHaveCount(0)
  await expect(panel(page, 'Depth').getByText(/from mid$/)).toHaveCount(0)
})

for (const path of ['/dydx/xyz:TSLA', '/dydx/xyz%3ATSLA'])
  test(`${path} marks its market and venue as current`, async ({ page }) => {
    await page.goto(path)
    await expect(
      page.getByRole('navigation', { name: 'Market' }).getByRole('link', { name: 'xyz:TSLA', exact: true }),
    ).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('navigation', { name: 'Venue' }).getByRole('link', { name: /^dYdX/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

test('the venues table is one Tab stop, the arrows walk it and Enter opens a venue', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const venues = panel(page, 'Venues')
  await venues.getByRole('group', { name: 'Venue list' }).focus()
  await expect(venues.getByRole('row', { name: /^Binance/ })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(venues.getByRole('row', { name: /^dYdX/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/dydx\/BTC$/)
})

test('the venues table marks the best bid and the best ask in text', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const venues = panel(page, 'Venues')
  await expect(venues.getByRole('row', { name: /^Binance/ })).toContainText('Best bid')
  await expect(venues.getByRole('row', { name: /^Orderly/ })).toContainText('Best ask')
})

for (const path of ['/hyperliquid/BTC?interval=7m', '/hyperliquid/BTC?group=-5', '/hyperliquid/BTC?group=abc'])
  test(`an unknown interval or group in the URL falls back to the defaults: ${path}`, async ({ page }) => {
    await openMarket(page, path)
    await expect(panel(page, 'Chart').getByRole('radio', { name: '1m', exact: true })).toBeChecked()
    await expect(panel(page, 'Order book').getByRole('combobox', { name: 'Group' })).toHaveValue('1')
  })

const ORDERLY_STEPS = ['0.1', '0.2', '0.5', '1', '2.5', '5']
const ORDERLY_STEP_NEAREST_50 = '5'

test('a group carried to a venue that does not offer it snaps to the nearest step', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m&group=50')
  await page
    .getByRole('navigation', { name: 'Venue' })
    .getByRole('link', { name: /^Orderly/ })
    .click()
  await expect(page).toHaveURL(/\/orderly\/BTC\?/)
  const book = panel(page, 'Order book')
  const group = book.getByRole('combobox', { name: 'Group' })
  await expect(group.getByRole('option')).toHaveText(ORDERLY_STEPS)
  await expect(group).toHaveValue(ORDERLY_STEP_NEAREST_50)
  await expect(book.getByText(/^Spread .* bps$/)).toBeVisible()
  const prices = await rowPrices(book)
  expect(prices.length).toBeGreaterThan(0)
  expect(prices.filter((px) => px % Number(ORDERLY_STEP_NEAREST_50) !== 0)).toEqual([])
})
