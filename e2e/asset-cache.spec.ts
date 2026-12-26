import { expect, test } from './fixtures'

test('a file of the build is kept for a year, and a missing one is not kept at all', async ({ page, request }) => {
  await page.goto('/hyperliquid/BTC')
  const built = await page.locator('link[rel="modulepreload"]').first().getAttribute('href')
  const found = await request.get(built ?? '')
  expect(found.status()).toBe(200)
  expect(found.headers()['cache-control']).toBe('public, max-age=31536000, immutable')

  for (const path of ['/assets/index-00000000.js', '/assets/worker-00000000.js']) {
    const missing = await request.get(path)
    expect(missing.status()).toBe(404)
    expect(missing.headers()['cache-control'], path).toBe('no-store')
  }
})
