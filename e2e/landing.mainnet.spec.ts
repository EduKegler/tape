import type { Page } from '@playwright/test'
import { expect, expectAccessible, send, test } from './fixtures'
import { RECORDED_AT } from './replay/clock'

const GAP = /^(?:\$[\d,]+|Under \$1) apart$/

const prices = (page: Page) => page.getByRole('list', { name: 'BTC mid prices by venue' })
const seen = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first()

/** The replay plays each book once. With the clock held no price grows old, and the venues that send whole books send them again, as they do every second. */
async function openLanding(page: Page) {
  await page.clock.setFixedTime(RECORDED_AT)
  await page.goto('/landing')
  await expect(prices(page).getByText('Live', { exact: true })).toHaveCount(4)
  await send(page, { again: 'hyperliquid' }, { again: 'orderly' })
  await expect(seen(page, 'Live now')).toBeVisible()
}

/** The rings are loaded after the text, so a test about them waits for them. */
async function openRings(page: Page) {
  await openLanding(page)
  await expect(page.locator('[data-stage="live"]')).toBeAttached()
}

type Places = Readonly<Record<string, readonly [x: number, y: number]>>

/** Where the marks that turn with the rings are: the price scale on the front ring, and the end of the callout's line. */
const marks = (page: Page): Promise<Places> =>
  page.locator('[data-part="dial"], [data-part="leader-dot"]').evaluateAll((found) =>
    Object.fromEntries(
      found
        .filter(
          (mark) => getComputedStyle(mark).opacity !== '0' && getComputedStyle(mark.parentElement!).opacity !== '0',
        )
        .map((mark) => {
          const { x, y } = mark.getBoundingClientRect()
          return [mark.textContent || 'bar', [x, y] as const]
        }),
    ),
  )

async function movedSince(page: Page, before: Places) {
  const after = await marks(page)
  const moves = Object.entries(before).map(([name, [left, top]]) => {
    const [nowLeft, nowTop] = after[name] ?? [left, top]
    return Math.hypot(nowLeft - left, nowTop - top)
  })
  return Math.max(...moves)
}

const afterFrames = (page: Page, count: number) =>
  page.evaluate(async (frames) => {
    for (let index = 0; index < frames; index++) await new Promise((drawn) => requestAnimationFrame(drawn))
  }, count)

const scrolled = (page: Page) => page.evaluate(() => scrollY)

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
  await openRings(page)
  await expect(seen(page, GAP)).toBeVisible()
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
  await expect(seen(page, '3 of 4 venues live. Missing Hyperliquid.')).toBeVisible()
  await expect(seen(page, /^Last update \d\d:\d\d:\d\d UTC$/)).toBeVisible()
  await send(page, { restore: 'hyperliquid' })
  await expect(prices(page).getByText('Live', { exact: true })).toHaveCount(4)
  await send(page, { again: 'hyperliquid' }, { again: 'orderly' })
  await expect(seen(page, 'Live now')).toBeVisible()
})

test('the terminal shows live panels that only lead to the order book', async ({ page }) => {
  await openLanding(page)
  const cover = page.getByRole('link', { name: 'Open the order book for BTC on Hyperliquid' })
  await cover.scrollIntoViewIfNeeded()
  await expect(page.getByText(/^Spread .* bps$/)).toBeVisible()
  const usable = await page
    .locator('form, input, textarea, select, button')
    .evaluateAll((controls) =>
      controls
        .filter((control) => !control.closest('[inert]'))
        .map((control) => /^[a-z]*/i.exec(control.textContent)?.[0]),
    )
  expect(usable, 'the only controls are the lights of the four venues').toEqual([
    'Binance',
    'Hyperliquid',
    'dYdX',
    'Orderly',
  ])
  await expect(page.getByText(/^(?:Buy \/ Long|Sell \/ Short|Connect|Enable)/)).toHaveCount(0)
  await cover.click()
  await expect(page).toHaveURL(/\/hyperliquid\/BTC$/)
  await expect(page.getByRole('heading', { level: 1, name: 'BTC order book on Hyperliquid' })).toBeAttached()
})

test('a venue stays lit until it is let go', async ({ page }) => {
  await openRings(page)
  const venue = page.getByRole('button', { name: /^Hyperliquid/ })
  await venue.click()
  await expect(venue).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(venue).toHaveAttribute('aria-pressed', 'false')
  await venue.click()
  await expect(venue).toHaveAttribute('aria-pressed', 'true')
  await venue.click()
  await expect(venue).toHaveAttribute('aria-pressed', 'false')
})

test('a mouse drag turns the rings, and the wheel over them scrolls the page', async ({ page }) => {
  await openRings(page)
  await page.mouse.move(900, 250)
  await page.mouse.down()
  await afterFrames(page, 3)
  const before = await marks(page)
  await page.mouse.move(1000, 260, { steps: 5 })
  await afterFrames(page, 3)
  expect(await movedSince(page, before)).toBeGreaterThan(20)
  expect(await scrolled(page)).toBe(0)
  await page.mouse.up()
  await page.mouse.wheel(0, 600)
  await expect.poll(() => scrolled(page)).toBeGreaterThan(400)
})

test('scrolling takes the rings apart into venues, then into strips', async ({ page }) => {
  await openRings(page)
  const layer = (heading: string) =>
    page.locator('section').filter({ has: page.getByRole('heading', { name: heading, exact: true }) })
  // The links of a screen that is still faded out open it when they get focus.
  await page
    .getByRole('navigation', { name: 'Binance markets' })
    .getByRole('link', { name: 'BTC' })
    .evaluate((link) => (link as HTMLElement).focus())
  await expect(layer('One ring, one venue.')).toHaveCSS('opacity', '1')
  await expect(layer('Same coin. Four prices.')).toHaveCSS('opacity', '0')
  await page.evaluate(() => scrollTo({ top: innerHeight * 3.4, behavior: 'instant' }))
  await expect(layer('Now line them up.')).toHaveCSS('opacity', '1')
  await expect(layer('One ring, one venue.')).toHaveCSS('opacity', '0')
  await expect(page.getByText(/^on \S+ (?:spot|perps)$/)).toHaveCount(2)
})

for (const [width, height] of [
  [1512, 861],
  [1440, 900],
  [1280, 720],
  [390, 844],
] as const)
  test.describe(`at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height } })

    test('the gap section scrolls in over the strips, down and back up', async ({ page }) => {
      await openRings(page)
      const headline = page.getByRole('heading', { level: 2, name: /apart\.$/ })
      /** Stops the page with the headline this far down the screen, and says what is painted on top there. */
      const topmostAt = (share: number) =>
        headline.evaluate(async (heading, down) => {
          const { top, height: tall } = heading.getBoundingClientRect()
          scrollBy({ top: top + tall / 2 - innerHeight * down, behavior: 'instant' })
          for (let index = 0; index < 3; index++) await new Promise((drawn) => requestAnimationFrame(drawn))
          const { left, top: at } = heading.getBoundingClientRect()
          const topmost = document.elementFromPoint(left + 40, at + tall / 2)
          return heading.contains(topmost) ? 'the headline' : topmost?.tagName
        }, share)
      const stops = [0.95, 0.8, 0.6, 0.4, 0.2]
      for (const share of [...stops, ...stops.toReversed()])
        expect(await topmostAt(share), `with the headline ${share * 100}% down the screen`).toBe('the headline')
      await expect(page.locator('canvas[data-part="stage"]'), 'the strips stay while they scroll away').toBeVisible()
    })
  })

test('sound is off until it is asked for, and saving a picture is not offered', async ({ page }) => {
  await page.addInitScript(() => {
    const Real = AudioContext
    window.AudioContext = class extends Real {
      constructor() {
        super()
        document.documentElement.dataset.sound = 'started'
      }
    }
  })
  await openRings(page)
  await expect(page.locator('html')).not.toHaveAttribute('data-sound', 'started')
  await page.getByRole('button', { name: 'Hear the trades' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-sound', 'started')
  await page.getByRole('button', { name: 'Mute the trades' }).click()
  await expect(page.getByRole('button', { name: 'Hear the trades' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save this frame' })).toHaveCount(0)
})

test.describe('on a phone with the browser bars showing', () => {
  test.use({ viewport: { width: 393, height: 659 } })

  test('every screen of the scroll still fits, so the rings stay in place', async ({ page }) => {
    await openRings(page)
    await expect(page.locator('[data-pinned]')).toBeAttached()
    await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('link', { name: 'Open the order book' }).first()).toBeInViewport({ ratio: 1 })
  })
})

test('without WebGL the still picture stays, with live prices beside it', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await openLanding(page)
  await afterFrames(page, 10)
  await expect(page.locator('[data-stage]')).toHaveCount(0)
  await expect(page.getByText(/^Picture recorded Dec 26, 2026/)).toBeVisible()
  await expect(seen(page, GAP)).toBeVisible()
  await expect(page.getByText(/Drag to spin/).filter({ visible: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Orderly/ })).toHaveCount(0)
})

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })

  test('the rings stay still and the page scrolls as a plain page', async ({ page }) => {
    await openRings(page)
    await expect(page.locator('[data-pinned]')).toHaveCount(0)
    const turnsInASecond = async () => {
      const before = await marks(page)
      await afterFrames(page, 60)
      return movedSince(page, before)
    }
    await expect.poll(turnsInASecond).toBe(0)
    for (const heading of ['One ring, one venue.', 'Now line them up.'])
      await expect(page.locator('section').filter({ hasText: heading }).first()).toHaveCSS('opacity', '1')
  })
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('the page still has its text, links, picture and recorded prices', async ({ page }) => {
    await page.goto('/landing')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Same coin. Four prices.')
    await expect(page.getByText('Live prices need JavaScript.')).toBeVisible()
    await expect(seen(page, 'Recorded Dec 26, 2026, 16:47 UTC')).toBeVisible()
    await expect(seen(page, GAP)).toBeVisible()
    for (const venue of ['Binance', 'Hyperliquid', 'dYdX', 'Orderly'])
      await expect(page.getByRole('navigation', { name: `${venue} markets` }).getByRole('link')).toHaveCount(3)
    await expect(page.getByRole('heading', { name: 'One book at a time.' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open the order book' }).first()).toHaveAttribute(
      'href',
      '/hyperliquid/BTC',
    )
  })
})

type Spot = readonly [x: number, y: number]

/** Real touches, which the browser may turn into a scroll. */
async function finger(page: Page) {
  const session = await page.context().newCDPSession(page)
  const dispatch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: Spot) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] })
  return {
    down: (at: Spot) => dispatch('touchStart', at),
    async slide([fromX, fromY]: Spot, [toX, toY]: Spot) {
      const steps = 10
      for (let step = 1; step <= steps; step++)
        await dispatch('touchMove', [fromX + ((toX - fromX) * step) / steps, fromY + ((toY - fromY) * step) / steps])
      await afterFrames(page, 3)
    },
    up: () => dispatch('touchEnd'),
  }
}

// Only Chromium lets a test send them.
if ((process.env.E2E_BROWSER ?? 'chromium') === 'chromium')
  for (const [device, width, height, at] of [
    ['phone', 390, 844, [150, 260]],
    ['tablet', 1180, 820, [800, 380]],
  ] as const)
    test.describe(`with a finger on a ${device}`, () => {
      test.use({ hasTouch: true, isMobile: true, viewport: { width, height } })

      test('a sideways drag holds the rings and an upward one scrolls the page', async ({ page }) => {
        await openRings(page)
        const touch = await finger(page)
        const rings = page.locator('[data-part="grab"]')
        await touch.down(at)
        await touch.slide(at, [at[0] + 100, at[1] + 8])
        await expect(rings).toHaveAttribute('data-held')
        expect(await scrolled(page)).toBe(0)
        await touch.up()
        await expect(rings).not.toHaveAttribute('data-held')
        await touch.down(at)
        await touch.slide(at, [at[0] + 10, at[1] - 220])
        await touch.up()
        await expect.poll(() => scrolled(page)).toBeGreaterThan(100)
      })
    })
