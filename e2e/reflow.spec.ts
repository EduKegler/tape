import { connectPanel, expect, openMarket, settled, test } from './fixtures'
import { INSIDE, ZOOMED_IN, crossedEdges } from './reflow'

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
