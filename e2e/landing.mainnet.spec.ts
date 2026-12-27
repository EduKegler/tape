import type { Page } from '@playwright/test'
import { expect, expectAccessible, openMarket, send, test } from './fixtures'
import { RECORDED_AT } from './replay/clock'

const GAP = /^(?:\$[\d,]+|Under \$1) apart$/

const prices = (page: Page) => page.getByRole('list', { name: 'BTC mid prices by venue' })
const seen = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first()

/** The replay plays each book once. With the clock held no price grows old, and the venues that send whole books send them again, as they do every second. */
async function openLanding(page: Page) {
  await page.clock.setFixedTime(RECORDED_AT)
  await page.goto('/')
  // A phone keeps this list out of sight, so it is not found by its role there.
  await expect(page.locator('[data-part="lights"]').getByText('Live', { exact: true })).toHaveCount(4)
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

test('the logo of a market opens the page without a reload, and its button goes back to the order book', async ({
  page,
}) => {
  await page.clock.setFixedTime(RECORDED_AT)
  await openMarket(page, '/binance/BTC')
  const asked: string[] = []
  page.on('request', (request) => request.isNavigationRequest() && asked.push(request.url()))
  await page.getByRole('link', { name: 'Tape' }).click()
  await expect(page).toHaveURL(/:\d+\/$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Same coin. Four prices.')
  await expect(page).toHaveTitle('Live BTC order book: compare prices on 4 exchanges · Tape')
  await expect(page.locator('[data-stage="live"]')).toBeAttached()
  await expect(prices(page).getByText('Live', { exact: true })).toHaveCount(4)
  await page.getByRole('link', { name: 'Open the order book' }).first().click()
  await expect(page).toHaveURL(/\/hyperliquid\/BTC$/)
  await expect(page.getByRole('heading', { level: 1, name: 'BTC order book on Hyperliquid' })).toBeAttached()
  expect(asked).toEqual([])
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

/** The words a reader sees in the paragraph that has this text, without the parts one screen hides. */
const readsAs = async (page: Page, words: string) =>
  (await page.locator('main p', { hasText: words }).last().innerText()).replace(/\s+/g, ' ')

const FEE = 'Tape charges a 1 bp (0.01%) builder fee on the value of each Hyperliquid fill.'

test('the page says what kind of venue each one is, and what a fill costs', async ({ page }) => {
  await page.goto('/')
  expect(await readsAs(page, 'The gap is the highest')).toContain(
    'The gap is the highest mid price minus the lowest. '
      + "A mid price is halfway between a venue's best bid and best ask. "
      + 'Binance is spot, priced in USDT. The other three are perps. A gap between them is normal. '
      + "Actual fills depend on bids, asks and available size. It isn't free money.",
  )
  expect(await readsAs(page, 'On Hyperliquid you can trade')).toContain(`never sees your wallet's key. ${FEE}`)
  await page.getByRole('link', { name: 'builder fee' }).click()
  await expect(page).toHaveURL(/\/terms$/)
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

/** Every piece of text or control a reader can see on the screen now, and whether it stays inside the margins. */
const onScreen = (page: Page) =>
  page.evaluate(() => {
    const isFaded = (element: Element | null): boolean =>
      element !== null && (Number(getComputedStyle(element).opacity) < 0.05 || isFaded(element.parentElement))
    const words = new Map<Element, string>()
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const { parentElement: parent, textContent } = walker.currentNode
      if (parent && textContent?.trim()) words.set(parent, textContent.trim())
    }
    const logo = document.querySelector('header svg')
    if (logo) words.set(logo, 'logo')
    return [...words].flatMap(([element, text]) => {
      const { left, right, top, bottom, width } = element.getBoundingClientRect()
      const isSeen = width > 1 && bottom > 0 && top < innerHeight && element.checkVisibility() && !isFaded(element)
      return isSeen ? [{ text, fits: left >= 8 && right <= innerWidth - 8 && top >= 0 && bottom <= innerHeight }] : []
    })
  })

const goToScreen = async (page: Page, screens: number) => {
  await page.evaluate((count) => scrollTo({ top: innerHeight * count, behavior: 'instant' }), screens)
  await afterFrames(page, 3)
}

for (const [width, height] of [
  [375, 553],
  [375, 667],
  [393, 659],
  [393, 852],
  [430, 932],
] as const)
  test.describe(`on a phone of ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, screen: { width, height } })

    test('the first screen has the logo, the rings, the headline, the gap and the button', async ({ page }) => {
      await openRings(page)
      await expect(page.locator('[data-pinned]')).toBeAttached()
      await afterFrames(page, 3)
      const found = await onScreen(page)
      expect(found.map(({ text }) => text)).toEqual([
        'Same coin.',
        'Four prices.',
        expect.stringMatching(GAP),
        'BTC mid prices',
        'Live now',
        'Open the order book',
        'logo',
      ])
      expect(found.filter(({ fits }) => !fits)).toEqual([])
    })

    test('no text runs past the margins on the way down', async ({ page }) => {
      await openRings(page)
      for (const [screens, words] of [
        [0.76, 'Each bar is money waiting at a price.'],
        [1.95, 'One ring, one venue.'],
        [3.15, 'Now line them up.'],
      ] as const) {
        await goToScreen(page, screens)
        const found = await onScreen(page)
        expect(found.map(({ text }) => text)).toContain(words)
        expect(found.filter(({ fits }) => !fits)).toEqual([])
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    })
  })

test.describe('on the narrowest phone', () => {
  test.use({ viewport: { width: 375, height: 667 }, screen: { width: 375, height: 667 } })

  test('text stays inside the margins while venues are missing', async ({ page }) => {
    await openRings(page)
    const outside = async () => (await onScreen(page)).filter(({ fits }) => !fits)
    for (const [dropped, words] of [
      ['orderly', '3 of 4 venues live.'],
      ['hyperliquid', '2 of 4 venues live.'],
      ['binance', 'No gap available'],
    ] as const) {
      await send(page, { drop: dropped })
      await expect(seen(page, words)).toBeVisible()
      expect(await outside(), `the first screen without ${dropped}`).toEqual([])
      for (const screens of [0.76, 1.95, 3.15]) {
        await goToScreen(page, screens)
        expect(await outside(), `${screens} screens down without ${dropped}`).toEqual([])
      }
      await goToScreen(page, 0)
    }
  })

  test('two prices over 100,000 fit side by side', async ({ page }) => {
    await openRings(page)
    await goToScreen(page, 3.15)
    const [bid, ask] = await page.locator('dd .num:visible').evaluateAll((shown) => {
      for (const price of shown) price.textContent = '108,888.88'
      return shown.map((price) => price.getBoundingClientRect().toJSON() as { left: number; right: number })
    })
    expect(bid!.left).toBeGreaterThanOrEqual(20)
    expect(ask!.left - bid!.right).toBeGreaterThanOrEqual(10)
    expect(ask!.right).toBeLessThanOrEqual(355.5)
  })

  test('recorded prices stay inside the margins', async ({ page }) => {
    await page.route(/worker/, (route) => route.abort())
    await page.goto('/')
    await expect(page.locator('[data-pinned]')).toBeAttached()
    await expect(seen(page, /^Recorded Dec 26, 2026/)).toBeVisible()
    for (const screens of [0, 0.76, 1.95, 3.15]) {
      await goToScreen(page, screens)
      expect(
        (await onScreen(page)).filter(({ fits }) => !fits),
        `${screens} screens down`,
      ).toEqual([])
    }
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 393, height: 659 }, screen: { width: 393, height: 852 } })

  test('nothing moves when prices go live or the drawing arrives', async ({ page }) => {
    await page.clock.setFixedTime(RECORDED_AT)
    let letDraw = () => {}
    const drawing = new Promise<void>((resolve) => (letDraw = resolve))
    await page.route(/\/stage[^/]*\.js/, async (route) => {
      await drawing
      await route.continue()
    })
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => document.fonts.ready)
    const places = () =>
      page
        .locator('h1, [data-part="first"] strong, [data-part="first"] a:visible')
        .evaluateAll((found) =>
          found.map((element) => element.getBoundingClientRect()).map(({ x, y, height }) => [x, y, height]),
        )
    await expect(page.getByRole('link', { name: 'Open the order book' }).first()).toBeVisible()
    const before = await places()
    expect(before).toHaveLength(3)
    await expect(seen(page, 'Live now').or(seen(page, /venues live/))).toBeVisible()
    expect(await places(), 'after prices went live').toEqual(before)
    letDraw()
    await expect(page.locator('[data-pinned]')).toBeAttached()
    await afterFrames(page, 3)
    expect(await places(), 'after the drawing arrived').toEqual(before)
  })

  test('the drawing and the scroll stay as they are while the browser bars slide', async ({ page }) => {
    await openRings(page)
    await goToScreen(page, 1.95)
    const facts = () =>
      page.locator('canvas[data-part="stage"]').evaluate((canvas: HTMLCanvasElement) => [canvas.width, scrollY])
    const before = await facts()
    // A test browser has no bars. This is the event they send while they slide.
    await page.evaluate(() => {
      for (let index = 0; index < 5; index++) dispatchEvent(new Event('resize'))
    })
    await afterFrames(page, 3)
    expect(await facts()).toEqual(before)
  })

  test('each venue says what can be done there, with links a finger can hit', async ({ page }) => {
    await openRings(page)
    await goToScreen(page, 1.95)
    await expect(seen(page, 'You can trade here.')).toBeVisible()
    await expect(page.getByText('Read only in Tape.').filter({ visible: true })).toHaveCount(3)
    await expect(page.getByText(/price levels a side/).filter({ visible: true })).toHaveCount(0)
    const links = page.getByRole('navigation', { name: /markets$/ }).getByRole('link')
    await expect(links).toHaveCount(12)
    const sizes = await links.evaluateAll((found) => found.map((link) => link.getBoundingClientRect()))
    for (const { width, height } of sizes) expect(Math.min(width, height)).toBeGreaterThanOrEqual(44)
    await links.nth(3).click()
    await expect(page).toHaveURL(/\/hyperliquid\/BTC$/)
  })

  test('the shorter text still says which venue is spot, and what a fill costs', async ({ page }) => {
    await page.goto('/')
    expect(await readsAs(page, 'The gap is the highest')).toContain(
      'The gap is the highest mid price minus the lowest. '
        + 'Binance is spot, priced in USDT. The other three are perps. A gap between them is normal. '
        + "It isn't free money.",
    )
    expect(await readsAs(page, 'On Hyperliquid you can trade')).toContain(`never sees your wallet's key. ${FEE}`)
  })

  test('the order book is a picture, and its panels and the sound are never loaded', async ({ page }) => {
    const asked: string[] = []
    page.on('request', (request) => asked.push(new URL(request.url()).pathname))
    await openRings(page)
    const picture = page.getByRole('img', { name: /^Tape's order book/ })
    await picture.scrollIntoViewIfNeeded()
    await expect(page.getByText('The real screen, captured Dec 26, 2026.')).toBeVisible()
    await expect.poll(() => asked.some((path) => path.includes('terminal.phone'))).toBe(true)
    expect(
      asked.filter((path) => path.includes('/terminal-')),
      'the wide picture',
    ).toEqual([])
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
    await afterFrames(page, 10)
    expect(asked.filter((path) => /TerminalPanels|sound|Readout/.test(path))).toEqual([])
  })

  test('turning the phone and turning it back keeps the reader where they were', async ({ page }) => {
    await openRings(page)
    await goToScreen(page, 1.95)
    await page.setViewportSize({ width: 734, height: 343 })
    await expect(page.getByRole('heading', { name: 'One ring, one venue.' })).toBeInViewport()
    await page.setViewportSize({ width: 393, height: 659 })
    await expect(page.locator('[data-pinned] [data-part="apart"]')).toHaveCSS('opacity', '1')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(393)
  })
})

test('a readout shows how the page runs, only when the address asks for it', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  await openRings(page)
  await expect(page.getByText(/fps, lowest/)).toHaveCount(0)
  expect(asked.filter((url) => url.includes('Readout'))).toEqual([])
  await page.goto('/?fps')
  await expect(page.getByText(/^\d+ fps, lowest/)).toBeVisible()
  await expect(page.getByText(/quality \d of \d/)).toBeVisible()
  await expect(page.getByText(/error: none/)).toBeVisible()
})

test('the drawing comes back after the phone takes the graphics away', async ({ page }) => {
  await openRings(page)
  const canvas = page.locator('canvas[data-part="stage"]')
  await canvas.evaluate(async (element: HTMLCanvasElement) => {
    const loss = element.getContext('webgl2')?.getExtension('WEBGL_lose_context')
    loss?.loseContext()
    await new Promise((lost) => element.addEventListener('webglcontextlost', lost, { once: true }))
    // The browser gives it back only after that event is over.
    await new Promise((next) => setTimeout(next))
    element.removeAttribute('data-tier')
    loss?.restoreContext()
  })
  // The new drawing writes its quality step when it starts.
  await expect(canvas).toHaveAttribute('data-tier')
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
    await page.goto('/')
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
