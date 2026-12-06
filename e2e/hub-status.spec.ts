import type { BrowserContext, Locator, Page } from '@playwright/test'
import type { VenueId } from '@tape/core/ids'
import { RECORDED_AT } from './replay/clock'
import { CONTROL } from './replay/control'
import type { Command } from './replay/control'
import { expect, expectAccessible, openMarket, panel, test } from './fixtures'
import { LIVE_REGION } from './live'

const LIFT_GAP_MS = 2_000

const footer = (page: Page) => page.getByRole('contentinfo')
const spread = (page: Page) => panel(page, 'Order book').getByText(/^Spread .* bps$/)

const send = (page: Page, command: Command) =>
  page.evaluate(
    ({ control, message }) => {
      const channel = new BroadcastChannel(control)
      channel.postMessage(message)
      channel.close()
    },
    { control: CONTROL, message: command },
  )

const swallowPageHide = () =>
  window.addEventListener('pagehide', (event) => event.stopImmediatePropagation(), { capture: true })

async function openTab(context: BrowserContext, path: string, { pagehide = true } = {}) {
  const tab = await context.newPage()
  if (!pagehide) await tab.addInitScript(swallowPageHide)
  await tab.clock.install({ time: RECORDED_AT })
  await openMarket(tab, path)
  return tab
}

async function expectBookRecovers(page: Page) {
  await send(page, { drop: 'hyperliquid' })
  await expect(panel(page, 'Order book').getByText(/^Reconnecting · \d+ s old$/)).toBeVisible()
  await send(page, { restore: 'hyperliquid' })
  await expect(spread(page)).toBeVisible()
}

test('one tab shows the shared hub with a socket per venue', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await expect(footer(page).getByText('Hub shared')).toBeVisible()
  await expect(footer(page).getByText('Tabs 1', { exact: true })).toBeVisible()
  await expect(footer(page).getByText('Sockets 4', { exact: true })).toBeVisible()
  await expectAccessible(page)
})

test('the book goes stale when its socket drops and live again after the replay reconnects', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await expectBookRecovers(page)
  await expect(footer(page).getByText('Sockets 4', { exact: true })).toBeVisible()
})

test('the book announces that it is reconnecting once, not its age every second', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await send(page, { drop: 'hyperliquid' })
  const book = panel(page, 'Order book')
  await expect(book.getByText(/^Reconnecting · \d+ s old$/)).toBeVisible()
  await expect(book.locator('[aria-live="polite"]')).toHaveText('Reconnecting')
})

test('a venue that drops is announced once, by the order book', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await send(page, { drop: 'hyperliquid' })
  await expect(panel(page, 'Order book').getByText(/^Reconnecting · \d+ s old$/)).toBeVisible()
  await expect(page.locator(LIVE_REGION).filter({ hasText: /Reconnecting/ })).toHaveCount(1)
})

test('the footer sentence is not announced when the venue changes', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await page.getByRole('navigation', { name: 'Venue' }).getByRole('link', { name: 'Binance' }).click()
  await expect(page).toHaveURL(/\/binance\//)
  await expect(footer(page).locator(LIVE_REGION)).toHaveText('')
})

test('a venue whose socket dropped keeps its quote in the venues table but loses its best mark', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const venues = panel(page, 'Venues')
  await expect(venues.getByRole('row', { name: /^Binance/ })).toContainText('Best bid')
  await send(page, { drop: 'binance' })
  const binance = venues.getByRole('row', { name: /^Binance/ })
  await expect(binance).not.toContainText('Best bid')
  await expect(venues.getByText(/^Best bid/)).toHaveCount(1)
  await expect(page.locator('[data-lifting]')).toHaveCount(0)
  await expectAccessible(page)
})

test('a venue that drops while its tab flashes for a lift stops flashing, so its stale quote stays readable', async ({
  page,
}) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const strip = page.getByRole('navigation', { name: 'Venue' })
  const bestBid = () => strip.getByRole('link').filter({ hasText: 'best Bid' })
  const venueOf = async (tab: Locator) => (await tab.getAttribute('href'))?.split('/')[1] as VenueId
  const holder = await venueOf(bestBid())
  await page.clock.fastForward(LIFT_GAP_MS)
  await send(page, { drop: holder })
  const lifted = bestBid()
  await expect(lifted).not.toHaveAttribute('href', new RegExp(`^/${holder}/`))
  await expect(lifted.locator('.wash')).toHaveCount(1)
  const venue = await venueOf(lifted)
  await send(page, { drop: venue })
  const tab = strip.locator(`a[href^="/${venue}/"]`)
  await expect(tab.getByText('Reconnecting')).toBeVisible()
  await page.evaluate(() => {
    const venues = document.querySelector('nav[aria-label="Venue"]')
    for (const animation of document.getAnimations()) {
      const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null
      if (!target || !venues?.contains(target)) continue
      animation.pause()
      animation.currentTime = 0
    }
  })
  await expectAccessible(page)
})

test('a market opened after its venue dropped shows the last book the hub had, with its age', async ({ page }) => {
  await openMarket(page, '/binance/BTC?interval=1m')
  await expect(panel(page, 'Venues').getByRole('row', { name: /^Hyperliquid .*\d/ })).toBeVisible()
  await send(page, { drop: 'hyperliquid' })
  await page
    .getByRole('navigation', { name: 'Venue' })
    .getByRole('link', { name: /Hyperliquid/ })
    .click()
  const book = panel(page, 'Order book')
  await expect(book.getByRole('button', { name: /^Bid / }).first()).toBeVisible()
  await expect(book.getByText(/^Reconnecting · \d+ s old$/)).toBeVisible()
  await expect(book.getByText('Waiting for Hyperliquid')).toHaveCount(0)
})

test('a market opened while its venue socket is down waits for the venue until the socket is back', async ({
  page,
}) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await expect(spread(page)).toBeVisible()
  await send(page, { drop: 'hyperliquid' })
  await page.getByRole('navigation', { name: 'Market' }).getByRole('link', { name: 'ETH', exact: true }).click()
  await expect(page).toHaveURL(/\/hyperliquid\/ETH/)
  for (const name of ['Order book', 'Trades', 'Depth']) {
    await expect(panel(page, name).getByText('Waiting for Hyperliquid')).toBeVisible()
    await expect(panel(page, name).getByText('Loading…')).toHaveCount(0)
  }
  await send(page, { restore: 'hyperliquid' })
  for (const name of ['Order book', 'Trades', 'Depth'])
    await expect(panel(page, name).getByText('Waiting for Hyperliquid')).toHaveCount(0)
})

test("a panel says the hub could not read the market's rules instead of loading forever", async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await send(page, { failRecording: 'hyperliquid.meta.json' })
  await page.getByRole('navigation', { name: 'Market' }).getByRole('link', { name: 'ETH', exact: true }).click()
  await expect(page).toHaveURL(/\/hyperliquid\/ETH/)
  const book = panel(page, 'Order book')
  await expect(book.getByText('Read failed', { exact: true })).toBeVisible()
  await expect(book.getByText('Loading…')).toHaveCount(0)
  await expect(book.getByRole('button', { name: 'Retry' })).toHaveCount(0)
  const header = page.getByRole('banner')
  await expect(header.getByText('Read failed', { exact: true })).toBeVisible()
  await expect(header.getByRole('button', { name: 'Retry' })).toHaveCount(0)
  await expectAccessible(page)
})

test('the book says how old it is when a live socket goes quiet', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await page.clock.fastForward(20_000)
  await expect(panel(page, 'Order book').getByText(/^No updates · 2\d s old$/)).toBeVisible()
})

test('a second tab shares the hub and its sockets', async ({ page, context }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const second = await openTab(context, '/hyperliquid/BTC')
  for (const tab of [page, second]) {
    await expect(footer(tab).getByText('Tabs 2', { exact: true })).toBeVisible()
    await expect(footer(tab).getByText('Sockets 4', { exact: true })).toBeVisible()
  }
  await expectAccessible(second)
})

test('closing a tab leaves the other one counted alone and still fed', async ({ page, context }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const second = await openTab(context, '/hyperliquid/BTC')
  await expect(footer(page).getByText('Tabs 2', { exact: true })).toBeVisible()
  await second.close()
  await expect(footer(page).getByText('Tabs 1', { exact: true })).toBeVisible()
  await expectBookRecovers(page)
})

test('a tab that dies without its pagehide leaves the other one counted alone and still fed', async ({
  page,
  context,
}) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const second = await openTab(context, '/hyperliquid/BTC', { pagehide: false })
  await expect(footer(page).getByText('Tabs 2', { exact: true })).toBeVisible()
  await second.close()
  await expect(footer(page).getByText('Tabs 1', { exact: true })).toBeVisible()
  await expectBookRecovers(page)
})

test('a dedicated hub counts only its own tab and stays out of the shared one', async ({ page, context }) => {
  await openMarket(page, '/binance/BTC?hub=dedicated')
  const shared = await openTab(context, '/hyperliquid/BTC?interval=1m')
  await expect(footer(page).getByText('Hub dedicated')).toBeVisible()
  await expect(footer(page).getByText('Tabs 1', { exact: true })).toBeVisible()
  await expect(footer(shared).getByText('Hub shared')).toBeVisible()
  await expect(footer(shared).getByText('Tabs 1', { exact: true })).toBeVisible()
  await expectAccessible(page)
})

test('with every socket down the status bar says prices are frozen, in its own height, and a panel says Offline with its age', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const box = () => footer(page).boundingBox()
  const live = await box()
  for (const venue of ['binance', 'hyperliquid', 'dydx', 'orderly'] as const) await send(page, { drop: venue })
  await expect(footer(page).getByText('Sockets 0', { exact: true })).toBeVisible()
  await expect(
    footer(page).getByText(
      'Offline. No venue socket is open, so every price on screen is frozen. Tape keeps retrying.',
    ),
  ).toBeVisible()
  expect(await box()).toEqual(live)
  await expect(panel(page, 'Order book').getByText(/^Offline · \d+ s old$/)).toBeVisible()
  await expect(page.locator(LIVE_REGION).filter({ hasText: /Offline/ })).toHaveCount(1)
  await expect(footer(page).locator(LIVE_REGION)).toHaveText(
    'Offline. No venue socket is open, so every price on screen is frozen. Tape keeps retrying.',
  )
  await expect(page.locator('[data-lifting]')).toHaveCount(0)
  await expectAccessible(page)
})
