import type { Page } from '@playwright/test'
import type { Network } from '@tape/core/ids'
import { CONTROL } from './replay/control'
import type { Command } from './replay/control'
import { expect, expectAccessible, openMarket, panel, test } from './fixtures'

const ticketOf = (page: Page) => panel(page, 'Order ticket')
const notionalOf = (page: Page) =>
  ticketOf(page)
    .getByRole('term')
    .filter({ hasText: /^Notional$/ })
    .locator('xpath=following-sibling::dd[1]')

async function touchField(page: Page, name: string, value: string) {
  const field = ticketOf(page).getByRole('textbox', { name, exact: true })
  await field.fill(value)
  await field.blur()
  return field
}

test('a venue that sends no orders has a ticket with no form and a link to one that does', async ({ page }) => {
  await openMarket(page, '/binance/BTC?group=10&interval=5m')
  const ticket = ticketOf(page)
  await expect(ticket.getByText('Read only', { exact: true })).toBeVisible()
  await expect(ticket.getByText("You can't trade on Binance in Tape.")).toBeVisible()
  await expect(ticket.getByRole('textbox')).toHaveCount(0)
  await expect(ticket.getByRole('button')).toHaveCount(0)
  await expect(panel(page, 'Account').getByText('Binance is read only in Tape.')).toBeVisible()
  await expectAccessible(page)
  await ticket.getByRole('link', { name: 'Trade on Hyperliquid' }).click()
  await expect(page).toHaveURL(/\/hyperliquid\/BTC\?group=10&interval=5m$/)
  await expect(ticket.getByRole('textbox', { name: 'Price (USDC)' })).toBeVisible()
})

const READ_ONLY_TABS: Record<Network, Record<'Binance' | 'Hyperliquid' | 'dYdX' | 'Orderly', boolean>> = {
  mainnet: { Binance: true, Hyperliquid: false, dYdX: true, Orderly: true },
  testnet: { Binance: true, Hyperliquid: false, dYdX: false, Orderly: false },
}

test(
  'a venue tab says read only when the build sends no orders there',
  { tag: '@each-network' },
  async ({ page, network }) => {
    await openMarket(page, '/hyperliquid/BTC?interval=1m')
    const strip = page.getByRole('navigation', { name: 'Venue' })
    for (const [label, readOnly] of Object.entries(READ_ONLY_TABS[network])) {
      const tab = strip.getByRole('link', { name: new RegExp(`^${label}`) })
      await expect(tab.getByText('Read only', { exact: true })).toHaveCount(readOnly ? 1 : 0)
    }
  },
)

test('the ticket starts as a limit buy', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = ticketOf(page)
  await expect(ticket.getByRole('button', { name: 'Buy / Long', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(ticket.getByRole('radio', { name: 'Limit', exact: true })).toBeChecked()
  await expect(ticket.getByRole('combobox', { name: 'Time in force' }).getByRole('option')).toHaveText([
    'Good til canceled',
    'Immediate or cancel',
    'Post only',
  ])
  await expect(notionalOf(page)).toHaveText('—')
  await expectAccessible(page)
})

test('the order type group is one Tab stop and the arrows change the type', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const types = ticketOf(page).getByRole('radiogroup', { name: 'Order type' })
  const limit = types.getByRole('radio', { name: 'Limit', exact: true })
  const market = types.getByRole('radio', { name: 'Market', exact: true })
  await limit.focus()
  await page.keyboard.press('ArrowRight')
  await expect(market).toBeFocused()
  await expect(market).toBeChecked()
  await page.keyboard.press('ArrowLeft')
  await expect(limit).toBeChecked()
  await page.keyboard.press('Tab')
  await expect(types.locator(':focus')).toHaveCount(0)
})

test('the ticket refuses a price with more decimals than the market has', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const size = ticketOf(page).getByRole('textbox', { name: 'Size (BTC)' })
  const before = await size.boundingBox()
  const price = await touchField(page, 'Price (USDC)', '1.23')
  await expect(ticketOf(page).getByText('At most 1 decimal')).toBeVisible()
  await expect(price).toHaveAttribute('aria-invalid', 'true')
  expect((await size.boundingBox())?.y).toBe(before?.y)
  await expectAccessible(page)
})

test('the ticket refuses a price that is not a number, zero or empty', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = ticketOf(page)
  await touchField(page, 'Price (USDC)', 'abc')
  await expect(ticket.getByText('Not a number')).toBeVisible()
  await touchField(page, 'Price (USDC)', '0')
  await expect(ticket.getByText('Price must be above zero')).toBeVisible()
  await touchField(page, 'Price (USDC)', '')
  await expect(ticket.getByText('Enter a price')).toBeVisible()
})

test('the ticket refuses a price between two Hyperliquid ticks', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await touchField(page, 'Price (USDC)', '80595.5')
  await expect(ticketOf(page).getByText('Price must be a multiple of 1')).toBeVisible()
})

test('the ticket refuses a size finer than the Hyperliquid step or below it', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = ticketOf(page)
  const size = await touchField(page, 'Size (BTC)', '0.000001')
  await expect(ticket.getByText('At most 5 decimals')).toBeVisible()
  await expect(size).toHaveAttribute('aria-invalid', 'true')
  await touchField(page, 'Size (BTC)', '0')
  await expect(ticket.getByText('Minimum is 0.00001')).toBeVisible()
  await touchField(page, 'Size (BTC)', '')
  await expect(ticket.getByText('Enter a size')).toBeVisible()
})

test('the size field reads its step and both amounts read as required', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = ticketOf(page)
  const size = ticket.getByRole('textbox', { name: 'Size (BTC)' })
  const price = ticket.getByRole('textbox', { name: 'Price (USDC)' })
  await expect(size).toHaveAccessibleDescription(/^Step /)
  await expect(size).toHaveAttribute('aria-required', 'true')
  await expect(price).toHaveAttribute('aria-required', 'true')
  await expect(price).toHaveAccessibleDescription('')
})

test('the touch hint fills the price with the best bid, or the best ask on a sell', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = ticketOf(page)
  const price = ticket.getByRole('textbox', { name: 'Price (USDC)' })
  await ticket.getByRole('button', { name: 'Bid 80,595', exact: true }).click()
  await expect(price).toHaveValue('80595')
  await ticket.getByRole('button', { name: 'Sell / Short', exact: true }).click()
  await ticket.getByRole('button', { name: 'Ask 80,596', exact: true }).click()
  await expect(price).toHaveValue('80596')
})

test('clicking a trade puts its price into the ticket', { tag: '@each-network' }, async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await panel(page, 'Trades').getByRole('button', { name: 'Buy 80,589 size 0.00062', exact: false }).first().click()
  await expect(ticketOf(page).getByRole('textbox', { name: 'Price (USDC)' })).toHaveValue('80589')
})

const replay = (page: Page, command: Command) =>
  page.evaluate(
    ({ control, message }) => {
      const channel = new BroadcastChannel(control)
      channel.postMessage(message)
      channel.close()
    },
    { control: CONTROL, message: command },
  )

test('a book row from a stale book warns under the price without blocking', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = ticketOf(page)
  const price = ticket.getByRole('textbox', { name: 'Price (USDC)' })
  const row = panel(page, 'Order book').getByRole('button', { name: /^Bid 80,595 / })
  await row.click()
  await expect(price).toHaveValue('80595')
  await expect(price).toHaveAccessibleDescription('')

  await replay(page, { drop: 'hyperliquid' })
  await expect(panel(page, 'Order book').getByText(/^Reconnecting · \d+ s old$/)).toBeVisible()
  await page.clock.fastForward(20_000)
  await row.click()
  await expect(price).toHaveAccessibleDescription(/^Book 2\d s old\. Check the market\.$/)
  const note = ticket.getByText(/^Book 2\d s old/)
  expect(await note.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await expect(price).toHaveAttribute('aria-invalid', 'false')

  await price.fill('80590')
  await expect(price).toHaveAccessibleDescription('')
})

test('a trade row from a stale book warns under the price without blocking', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const price = ticketOf(page).getByRole('textbox', { name: 'Price (USDC)' })
  await replay(page, { drop: 'hyperliquid' })
  await expect(panel(page, 'Order book').getByText(/^Reconnecting · \d+ s old$/)).toBeVisible()
  await page.clock.fastForward(20_000)
  await panel(page, 'Trades').getByRole('button').first().click()
  await expect(price).not.toHaveValue('')
  await expect(price).toHaveAccessibleDescription(/^Book 2\d s old\. Check the market\.$/)
  await expect(price).toHaveAttribute('aria-invalid', 'false')
})

test('a book row from a market opened after its venue dropped warns under the price', async ({ page }) => {
  await openMarket(page, '/binance/BTC?interval=1m')
  await expect(panel(page, 'Venues').getByRole('row', { name: /^Hyperliquid .*\d/ })).toBeVisible()
  await replay(page, { drop: 'hyperliquid' })
  await page
    .getByRole('navigation', { name: 'Venue' })
    .getByRole('link', { name: /Hyperliquid/ })
    .click()
  const book = panel(page, 'Order book')
  await expect(book.getByText(/^Reconnecting · \d+ s old$/)).toBeVisible()
  await page.clock.fastForward(20_000)
  await book.getByRole('button', { name: /^Bid / }).first().click()
  const price = ticketOf(page).getByRole('textbox', { name: 'Price (USDC)' })
  await expect(price).not.toHaveValue('')
  await expect(price).toHaveAccessibleDescription(/^Book 2\d s old\. Check the market\.$/)
})

test('a market buy hides the price, offers slippage and prices the notional at the ask', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = ticketOf(page)
  await ticket.getByRole('radio', { name: 'Market', exact: true }).click()
  await expect(ticket.getByRole('textbox', { name: 'Price (USDC)' })).toHaveCount(0)
  await expect(ticket.getByRole('combobox', { name: 'Time in force' })).toHaveCount(0)
  const slippage = ticket.getByRole('radiogroup', { name: 'Max slippage' })
  await expect(slippage.getByRole('radio', { name: '1%', exact: true })).toBeChecked()
  await slippage.getByRole('radio', { name: '0.5%', exact: true }).click()
  await expect(slippage.getByRole('radio', { name: '0.5%', exact: true })).toBeChecked()
  await touchField(page, 'Size (BTC)', '0.01')
  await expect(notionalOf(page)).toHaveText('805.96 USDC')
  await expectAccessible(page)
})

const NETWORK_ASIDE: Record<Network, string> = { mainnet: 'Mainnet', testnet: 'Testnet' }

test('the ticket says which network the build is', { tag: '@each-network' }, async ({ page, network }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = ticketOf(page)
  await expect(ticket.getByText(NETWORK_ASIDE[network], { exact: true })).toBeVisible()
  await expectAccessible(page)
})
