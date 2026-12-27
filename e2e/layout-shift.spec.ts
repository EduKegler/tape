import type { Page } from '@playwright/test'
import { VENUE_IDS } from '@tape/core/ids'
import { deferred, expect, panel, test } from './fixtures'

/** The most a page may score and still rate "good" on https://web.dev/articles/cls. */
const GOOD_CLS = 0.1

declare global {
  interface Window {
    takeShifts: () => PerformanceEntry[]
  }
}

const watchShifts = (page: Page) =>
  page.addInitScript(() => {
    const shifts: PerformanceEntry[] = []
    const observer = new PerformanceObserver((list) => shifts.push(...list.getEntries()))
    observer.observe({ type: 'layout-shift', buffered: true })
    window.takeShifts = () => [...shifts, ...observer.takeRecords()]
  })

/** Every shift since the page opened, added up. CLS keeps only the worst five seconds, so it is never above this. */
const totalShift = (page: Page) =>
  page.evaluate(() =>
    window.takeShifts().reduce((total, shift) => total + ('value' in shift ? Number(shift.value) : 0), 0),
  )

const SIZES = [
  { width: 390, height: 844 },
  { width: 640, height: 844 },
  { width: 768, height: 844 },
  { width: 844, height: 390 },
]

// Only Chromium reports layout shifts and opens a page as a phone.
if ((process.env.E2E_BROWSER ?? 'chromium') === 'chromium')
  for (const viewport of SIZES)
    test.describe(`on a ${viewport.width}×${viewport.height} touch screen`, () => {
      test.use({ hasTouch: true, isMobile: true, viewport })

      for (const venue of VENUE_IDS)
        test(`the ${venue} page keeps its place while the data lands`, async ({ page }) => {
          const reads = deferred<null>()
          await page.route(
            (url) => url.hostname !== '127.0.0.1',
            async (route) => {
              await reads.promise
              await route.fallback()
            },
          )
          await watchShifts(page)
          await page.goto(`/${venue}/BTC?interval=1m`)
          await expect(panel(page, 'Order book').getByText(/^Spread .* bps$/)).toBeVisible()
          const waiting = page.getByRole('banner').getByRole('definition').filter({ hasText: /^—$/ })
          await expect(waiting).toHaveCount(2)

          reads.resolve(null)
          await expect(waiting).toHaveCount(0)
          await expect(panel(page, 'Chart').getByLabel('Latest candle')).toBeAttached()
          await expect(panel(page, 'Order ticket').getByText('Loading market rules…')).toHaveCount(0)
          expect(await totalShift(page)).toBeLessThanOrEqual(GOOD_CLS)
        })
    })
