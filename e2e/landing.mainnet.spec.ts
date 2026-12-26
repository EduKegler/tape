import type { Page } from '@playwright/test'
import { expect, expectAccessible, send, test } from './fixtures'

const GAP = /^(?:\$[\d,]+|Under \$1) apart$/

async function openLanding(page: Page) {
  await page.goto('/landing')
  await expect(page.getByText('Live now').first()).toBeVisible()
  // The recording ends within seconds. With the clock held, its last prices do not grow old.
  await page.clock.setFixedTime(await page.evaluate(() => Date.now()))
}

const prices = (page: Page) => page.getByRole('list', { name: 'BTC mid prices by venue' })

test('the page asks engines to skip it, and nothing on the site points engines at it', async ({ page, request }) => {
  await page.goto('/landing')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
  expect(await (await request.get('/sitemap.xml')).text()).not.toContain('landing')
  // A blocked page could not show its noindex.
  expect(await (await request.get('/robots.txt')).text()).not.toContain('Disallow')
  await page.goto('/hyperliquid/BTC')
  await expect(page.locator('a[href*="landing"]')).toHaveCount(0)
})

test('it reads the four venues live and says how far apart they are', async ({ page }) => {
  await openLanding(page)
  await expect(page.getByText(GAP).first()).toBeVisible()
  await expect(
    prices(page)
      .getByRole('listitem')
      .filter({ hasText: /\d\.\d{2}/ }),
  ).toHaveCount(4)
  await expectAccessible(page)
})

test('a venue that drops leaves the gap, is named as missing, and comes back', async ({ page }) => {
  await openLanding(page)
  await send(page, { drop: 'hyperliquid' })
  await expect(page.getByText('3 of 4 venues live. Missing Hyperliquid.').first()).toBeVisible()
  await expect(page.getByText(/^Last update \d\d:\d\d:\d\d UTC$/).last()).toBeVisible()
  await send(page, { restore: 'hyperliquid' })
  await expect(page.getByText('Live now').first()).toBeVisible()
})

test('the terminal shows live panels that only lead to the order book', async ({ page }) => {
  await openLanding(page)
  const cover = page.getByRole('link', { name: 'Open the order book for BTC on Hyperliquid' })
  await cover.scrollIntoViewIfNeeded()
  await expect(page.getByText(/^Spread .* bps$/)).toBeVisible()
  const usable = await page
    .locator('form, input, textarea, select, button')
    .evaluateAll((controls) => controls.filter((control) => !control.closest('[inert]')).length)
  expect(usable).toBe(0)
  await expect(page.getByText(/^(?:Buy \/ Long|Sell \/ Short|Connect|Enable)/)).toHaveCount(0)
  await cover.click()
  await expect(page).toHaveURL(/\/hyperliquid\/BTC$/)
  await expect(page.getByRole('heading', { level: 1, name: 'BTC order book on Hyperliquid' })).toBeAttached()
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('the page still has its text, links, picture and recorded prices', async ({ page }) => {
    await page.goto('/landing')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Same coin. Four prices.')
    await expect(page.getByText('Live prices need JavaScript.')).toBeVisible()
    await expect(page.getByText('Recorded Dec 26, 2026, 16:47 UTC').first()).toBeVisible()
    await expect(page.getByText(GAP).first()).toBeVisible()
    for (const venue of ['Binance', 'Hyperliquid', 'dYdX', 'Orderly'])
      await expect(page.getByRole('navigation', { name: `${venue} markets` }).getByRole('link')).toHaveCount(3)
    await expect(page.getByRole('heading', { name: 'One book at a time.' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open the order book' }).first()).toHaveAttribute(
      'href',
      '/hyperliquid/BTC',
    )
  })
})
