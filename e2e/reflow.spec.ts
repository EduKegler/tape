import { connectPanel, expect, openMarket, panel, settled, test } from './fixtures'
import { INSIDE, ZOOMED_IN, crossedEdges, cutText, sideways } from './reflow'

test('at 320 px the market page keeps every header stat, the candle values and the footer note', async ({ page }) => {
  await page.setViewportSize(ZOOMED_IN)
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await expect(page.getByRole('banner').getByText('Funding 1h')).toBeAttached()
  await expect(panel(page, 'Chart').getByRole('definition').first()).toBeAttached()
  expect(await sideways(page)).toBe(0)
  expect(await cutText(page.getByRole('banner'))).toEqual([])
  expect(await cutText(panel(page, 'Chart').locator('header'))).toEqual([])
  expect(await cutText(page.getByRole('contentinfo'))).toEqual([])
})

test('at 320 px the connect panel stays inside the window', async ({ page }) => {
  await page.setViewportSize(ZOOMED_IN)
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await page.getByRole('banner').getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(connectPanel(page)).toBeVisible()
  await settled(page)
  expect(await crossedEdges(connectPanel(page))).toEqual(INSIDE)
  const close = connectPanel(page).getByRole('button', { name: 'Close', exact: true })
  await close.scrollIntoViewIfNeeded()
  await expect(close).toBeInViewport()
})

for (const size of [
  { width: 640, height: 400 },
  { width: 768, height: 1024 },
])
  test(`at ${size.width} px the venue strip shows each tab whole`, async ({ page }) => {
    await page.setViewportSize(size)
    await openMarket(page, '/hyperliquid/BTC?interval=1m')
    expect(await cutText(page.getByRole('navigation', { name: 'Venue' }))).toEqual([])
  })
