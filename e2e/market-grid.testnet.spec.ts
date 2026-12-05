import type { Page } from '@playwright/test'
import { connectWallet, expect, openMarket, panel, test } from './fixtures'
import { fakeHyperliquid } from './hyperliquid'

// Chromium's IntersectionObserver clips a row that sits on a fractional pixel by up to a pixel, 4 % of a 24 px row.
const WHOLE = { ratio: 0.95 }

const PANELS = ['Order ticket', 'Account', 'Chart', 'Order book', 'Trades', 'Depth', 'Venues']

async function focusedRegion(page: Page) {
  if (await page.getByRole('banner').locator(':focus').count()) return 'header'
  if (await page.getByRole('navigation', { name: 'Venue' }).locator(':focus').count()) return 'venue strip'
  if (await page.getByRole('contentinfo').locator(':focus').count()) return 'status bar'
  for (const title of PANELS) if (await panel(page, title).locator(':focus').count()) return title
  return null
}

async function regionsFromHeaderToStatusBar(page: Page) {
  await page.getByRole('banner').getByRole('link').first().focus()
  const stops = [await focusedRegion(page)]
  while (stops.at(-1) !== 'status bar' && stops.length < 60) {
    await page.keyboard.press('Tab')
    stops.push(await focusedRegion(page))
  }
  return stops
}

test('Tab walks the header, the venue strip, the ticket, the account, the market panels and the status bar', async ({
  page,
  wallet: _wallet,
}) => {
  await fakeHyperliquid(page, 'testnet')
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await connectWallet(page, panel(page, 'Order ticket').getByRole('button', { name: 'Connect wallet' }))
  await expect(panel(page, 'Account').getByRole('button', { name: 'Deposit', exact: true })).toBeVisible()
  const stops = await regionsFromHeaderToStatusBar(page)
  expect(stops.filter((region, index) => region !== stops[index - 1])).toEqual([
    'header',
    'venue strip',
    'Order ticket',
    'Account',
    'Chart',
    'Order book',
    'Trades',
    'Venues',
    'status bar',
  ])
  expect(stops.indexOf('Order ticket') + 1).toBeLessThanOrEqual(15)
})

test('the arrows move between the account tabs', async ({ page, wallet: _wallet }) => {
  await fakeHyperliquid(page, 'testnet')
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await connectWallet(page, panel(page, 'Order ticket').getByRole('button', { name: 'Connect wallet' }))
  await expect(panel(page, 'Account').getByRole('button', { name: 'Deposit', exact: true })).toBeVisible()
  const tabs = panel(page, 'Account').getByRole('radiogroup', { name: 'Account view' })
  const orders = tabs.getByRole('radio', { name: /^Orders/ })
  await tabs.getByRole('radio', { name: /^Positions/ }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(orders).toBeChecked()
  await expect(orders).toBeFocused()
})

async function enable(page: Page) {
  const hyperliquid = await fakeHyperliquid(page, 'testnet')
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await connectWallet(page, ticket.getByRole('button', { name: 'Connect wallet' }))
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(ticket.getByRole('button', { name: 'Enable trading' })).toHaveCount(0)
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeVisible()
  return { hyperliquid, ticket }
}

test("at 1280×800 the ticket's send button and outcome stay in view with two take profits", async ({
  page,
  wallet: _wallet,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => ({
    json: {
      status: 'ok',
      response: {
        type: 'order',
        data: { statuses: [{ resting: { oid: 1 } }, 'waitingForFill', 'waitingForFill'] },
      },
    },
  })
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('checkbox', { name: 'Take profit and stop loss' }).check()
  await ticket.getByRole('button', { name: 'Add take profit' }).click()
  for (const [leg, price, share] of [
    [1, '75000', '60'],
    [2, '76000', '40'],
  ] as const) {
    await ticket.getByRole('textbox', { name: `Take profit ${leg}`, exact: true }).fill(price)
    await ticket.getByRole('textbox', { name: `Size ${leg} (%)` }).fill(share)
  }
  await expect(ticket.getByRole('list', { name: 'Take profit sizes' }).getByRole('listitem')).toHaveCount(2)
  const send = ticket.getByRole('button', { name: 'Buy / Long BTC' })
  await expect(send).toBeInViewport(WHOLE)
  await send.click()
  const outcome = ticket.getByRole('status')
  await expect(outcome).toHaveText('Order resting. Resting as order 1')
  await expect(outcome).toBeInViewport(WHOLE)
})

test("at 1280×800 the ticket's send button stays in view with the most scale orders", async ({
  page,
  wallet: _wallet,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const { ticket } = await enable(page)
  await ticket.getByRole('radio', { name: 'Scale', exact: true }).click()
  const most = /^Up to (\d+)$/.exec((await ticket.getByText(/^Up to \d+$/).textContent()) ?? '')?.[1]
  expect(most).toBe('20')
  await ticket.getByRole('textbox', { name: 'Start price' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'End price' }).fill('71000')
  await ticket.getByRole('textbox', { name: 'Orders' }).fill(most!)
  // 0.02 BTC over 20 legs is 0.001 BTC a leg, 70 USDC at 70000, above Hyperliquid's 10 USDC order minimum.
  await ticket.getByRole('textbox', { name: 'Total size (BTC)' }).fill('0.02')
  await expect(ticket.getByRole('list', { name: 'Scale orders' }).getByRole('listitem')).toHaveCount(20)
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeInViewport(WHOLE)
})
