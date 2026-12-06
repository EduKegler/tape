import type { Page } from '@playwright/test'
import { expect, expectAccessible, openMarket, panel, test } from './fixtures'

test.use({ timezoneId: 'UTC' })

/**
 * The six bars of hyperliquid.candleSnapshot.json, 01:34 to 01:39 UTC, as the legend prints open, high, low, close and
 * volume. The volumes 33.77859, 3.98612, 44.77725, 8.1322, 14.29763 and 12.60585 round to two places, as the chart's axis does.
 */
const SNAPSHOT_BARS = [
  ['80,715', '80,722', '80,656', '80,682', '33.78'],
  ['80,682', '80,707', '80,655', '80,656', '3.99'],
  ['80,656', '80,656', '80,620', '80,645', '44.78'],
  ['80,645', '80,696', '80,645', '80,690', '8.13'],
  ['80,691', '80,692', '80,595', '80,596', '14.3'],
  ['80,596', '80,614', '80,581', '80,609', '12.61'],
]

const ticker = (page: Page) => page.getByRole('banner').getByRole('definition')

test('the ticker shows the last trade and the perp stats Hyperliquid recorded', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await expect(page.getByRole('banner').getByRole('term')).toHaveText([
    'Last price',
    '24h',
    'Volume',
    'Funding 1h',
    'Index',
  ])
  await expect(ticker(page)).toHaveText(['Buy 80,589', '-0.40%', '2.11B', '+0.0013%', '80,641.2'])
  await expectAccessible(page)
})

test('the ticker shows a sub-dollar index with every digit Hyperliquid recorded', async ({ page }) => {
  await page.goto('/hyperliquid/kPEPE?interval=1m')
  await expect(page.getByRole('banner').getByRole('term')).toHaveText([
    'Last price',
    '24h',
    'Volume',
    'Funding 1h',
    'Index',
  ])
  await expect(ticker(page).nth(4)).toHaveText('0.005035')
})

test('a spot ticker has no funding or index', async ({ page }) => {
  await openMarket(page, '/binance/BTC?interval=1m')
  await expect(page.getByRole('banner').getByRole('term')).toHaveText(['Last price', '24h', 'Volume'])
})

test("the trade feed lists the newest trade first in the browser's time zone", async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const trades = panel(page, 'Trades')
  await expect(trades.getByRole('button').first()).toHaveAccessibleName('Buy 80,589 size 0.00062 at 01:40:06')
  await expect(trades.getByText('Loading…')).toBeHidden()
})

test('the depth chart draws the book', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const depth = panel(page, 'Depth').getByRole('img', { name: 'Cumulative order book depth' })
  // Hyperliquid's l2Book frames are whole 20-level books. In both recorded BTC frames the deepest ask sits 19.5 from the mid,
  // nearer than the deepest bid: 80595/80596 with asks to 80615 and bids to 80568 (mid 80595.5), and 80608/80609 with 80628 and 80582.
  await expect(panel(page, 'Depth').getByText('±19.5 from mid', { exact: true })).toBeVisible()
  // The two recorded BTC l2Book frames, summed by hand within 19.5 of each mid: 25.45079 and 127.24615 around 80,608.5,
  // 13.03318 and 146.63744 around 80,595.5. The replay alternates them.
  await expect(depth).toHaveAccessibleName(
    /^Cumulative order book depth\. Bids (25\.45 BTC, asks 127\.25 BTC within ±19\.5 of mid 80,608\.5|13\.03 BTC, asks 146\.64 BTC within ±19\.5 of mid 80,595\.5)\.$/,
  )
  await expect
    .poll(() =>
      depth.evaluate((canvas: HTMLCanvasElement) =>
        canvas.width > 0 && canvas.height > 0
          ? (canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data.some(Boolean) ?? false)
          : false,
      ),
    )
    .toBe(true)
})

test('changing the interval reloads the candle history for it', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const chart = panel(page, 'Chart')
  const history = page.waitForRequest(
    (request) =>
      request.url().endsWith('/info')
      && request.postData()?.includes('"candleSnapshot"') === true
      && request.postData()?.includes('"interval":"1h"') === true,
  )
  await chart.getByRole('radio', { name: '1h', exact: true }).click()
  await history
  await expect(page).toHaveURL(/[?&]interval=1h(&|$)/)
  await expect(chart.getByRole('radio', { name: '1h', exact: true })).toBeChecked()
  await expect(chart.getByLabel('Latest candle').getByRole('definition')).toHaveCount(5)
  await expect(chart.getByText('Could not load history.')).toBeHidden()
  await expectAccessible(page)
})

test('the candle chart reads by keyboard, with the legend on the candle under the crosshair', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const chart = panel(page, 'Chart')
  const plot = chart.getByRole('group', { name: /^BTC-\w+ 1m candles, Hyperliquid$/ })
  // Highest high 80,722 (01:34), lowest low 80,581 (01:39), first open 80,715 and last close 80,609,
  // so (80,609 - 80,715) / 80,715 = -0.13%.
  await expect(plot).toHaveAccessibleDescription(
    /^6 candles\. High 80,722, low 80,581, change -0\.13% from the first open to the last close\. /,
  )
  await plot.focus()
  await page.keyboard.press('Home')
  const legend = chart.getByRole('group', { name: /^Candle / })
  await expect(legend.getByRole('definition')).toHaveText(SNAPSHOT_BARS[0] ?? [])
  await expect(chart.getByText(/: open 80,715, high 80,722, low 80,656, close 80,682$/)).toBeAttached()
  await page.keyboard.press('ArrowRight')
  await expect(legend.getByRole('definition')).toHaveText(SNAPSHOT_BARS[1] ?? [])
  await page.keyboard.press('Escape')
  await expect(chart.getByRole('group', { name: 'Latest candle' })).toBeVisible()
  await expect(plot).toBeFocused()
  await expectAccessible(page)
})

test('the candle chart legend follows the pointer, and Escape clears the crosshair', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const chart = panel(page, 'Chart')
  const plot = chart.getByRole('group', { name: /^BTC-\w+ 1m candles, Hyperliquid$/ })
  // lightweight-charts draws its pane, price axis and time axis on separate canvases; the pane is the largest.
  const pane = await plot.evaluate((host) => {
    const [largest] = [...host.querySelectorAll('canvas')]
      .map((canvas) => canvas.getBoundingClientRect())
      .sort((left, right) => right.width * right.height - left.width * left.height)
    const box = largest ?? new DOMRect()
    return { left: box.left, top: box.top, width: box.width, height: box.height }
  })
  expect(pane.width, 'the chart drew no pane').toBeGreaterThan(0)
  // With barSpacing 10 and rightOffset 3 the latest bar sits 35 px in from the pane's right edge, so 55 px in is two bars older.
  await page.mouse.move(pane.left + pane.width - 55, pane.top + pane.height / 2)
  const older = chart.getByRole('group', { name: /^Candle / })
  await expect(older).toBeVisible()
  expect(SNAPSHOT_BARS).toContainEqual(await older.getByRole('definition').allTextContents())
  await page.keyboard.press('Escape')
  await expect(chart.getByRole('group', { name: 'Latest candle' })).toBeVisible()
})
