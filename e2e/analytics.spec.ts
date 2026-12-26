import type { Page } from '@playwright/test'
import type { Batch } from '#/analytics/events'
import { expect, openMarket, test } from './fixtures'

const FLUSH_MS = 5_000

test('the first pageview of the home page carries the UTM tags of the link', async ({ page }) => {
  await page.goto('/?utm_source=reddit&utm_campaign=launch&ref=abc')
  await expect(page.locator('[data-stage="live"]')).toBeAttached()

  expect(await firstBeacon(page)).toMatchObject({
    events: [[expect.any(Number), { event: '$pageview', path: '/', utm_source: 'reddit', utm_campaign: 'launch' }]],
  })
})

test('?internal=1 marks the browser as internal traffic across reloads, and ?internal=0 clears it', async ({
  page,
}) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m&internal=1')
  expect((await firstBeacon(page)).internal).toBe(true)

  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  expect((await firstBeacon(page)).internal).toBe(true)

  await openMarket(page, '/hyperliquid/BTC?interval=1m&internal=0')
  expect(await firstBeacon(page)).not.toHaveProperty('internal')
})

async function firstBeacon(page: Page): Promise<Batch> {
  const beacon = page.waitForRequest((request) => new URL(request.url()).pathname === '/r1')
  await page.clock.runFor(FLUSH_MS)
  return (await beacon).postDataJSON() as Batch
}
