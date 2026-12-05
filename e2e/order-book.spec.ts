import type { Locator } from '@playwright/test'
import { expect, expectAccessible, openMarket, panel, test } from './fixtures'

const rowPrices = async (book: Locator) =>
  [...(await book.ariaSnapshot()).matchAll(/button "(?:Bid|Ask) ([\d,.]+) /g)].map((match) =>
    Number(match[1]?.replaceAll(',', '')),
  )

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('the book says it is loading before any data', async ({ page }) => {
    await page.goto('/hyperliquid/BTC?interval=1m')
    await expect(panel(page, 'Order book').getByText('Loading…')).toBeVisible()
  })

  test('a group in the URL is selected on first paint', async ({ page }) => {
    await page.goto('/hyperliquid/BTC?interval=1m&group=10')
    await expect(panel(page, 'Order book').getByRole('combobox', { name: 'Group' })).toHaveValue('10')
  })
})

test('grouping the book rounds every price to the group and writes it into the URL', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const book = panel(page, 'Order book')
  const group = book.getByRole('combobox', { name: 'Group' })
  await expect(group.getByRole('option')).toHaveText(['1', '2', '5', '10', '25', '50'])
  await group.selectOption('10')
  await expect(page).toHaveURL(/[?&]group=10(&|$)/)
  await expect(book.getByRole('button', { name: /^(Bid|Ask) 80,590 / })).toBeVisible()
  await expect(book.getByRole('button', { name: /^(Bid|Ask) 80,600 / })).toBeVisible()
  const prices = await rowPrices(book)
  expect(prices.length).toBeGreaterThan(0)
  expect(prices.filter((px) => px % 10 !== 0)).toEqual([])
  await expectAccessible(page)
})

test('clicking the best bid puts its price into the ticket', { tag: '@each-network' }, async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  const price = ticket.getByRole('textbox', { name: 'Price (USDC)' })
  await expect(price).toHaveValue('')
  await expect(ticket.getByRole('button', { name: 'Bid 80,595', exact: true })).toBeVisible()
  await panel(page, 'Order book')
    .getByRole('button', { name: /^Bid 80,595 / })
    .click()
  await expect(price).toHaveValue('80595')
  await expectAccessible(page)
})

test('the book and the trades are one Tab stop each, and the arrows walk their rows', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const book = panel(page, 'Order book')
  const asks = book.getByRole('button', { name: /^Ask / })
  const lowestBid = book.getByRole('button', { name: /^Bid / }).last()
  await book.getByRole('combobox', { name: 'Group' }).focus()
  await page.keyboard.press('Tab')
  await expect(asks.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(asks.nth(1)).toBeFocused()
  await page.keyboard.press('End')
  await expect(lowestBid).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(panel(page, 'Trades').getByRole('button').first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(panel(page, 'Trades').getByRole('button').nth(1)).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(lowestBid).toBeFocused()
  const price = /^Bid ([\d,]+)/.exec((await lowestBid.textContent()) ?? '')?.[1]
  await page.keyboard.press('Enter')
  await expect(panel(page, 'Order ticket').getByRole('textbox', { name: 'Price (USDC)' })).toHaveValue(
    price!.replaceAll(',', ''),
  )
})

test('Enter on a trade row puts its price into the ticket', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const book = panel(page, 'Order book')
  const trades = panel(page, 'Trades').getByRole('button')
  await book.getByRole('button', { name: /^Bid / }).last().focus()
  await page.keyboard.press('Tab')
  await expect(trades.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(trades.nth(1)).toBeFocused()
  const price = /^(?:Buy|Sell) ([\d,.]+)/.exec((await trades.nth(1).textContent()) ?? '')?.[1]
  await page.keyboard.press('Enter')
  await expect(panel(page, 'Order ticket').getByRole('textbox', { name: 'Price (USDC)' })).toHaveValue(
    price!.replaceAll(',', ''),
  )
})

test('clicking an ask puts its price into the ticket and keeps the side', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await panel(page, 'Order book')
    .getByRole('button', { name: /^Ask 80,596 / })
    .click()
  await expect(ticket.getByRole('textbox', { name: 'Price (USDC)' })).toHaveValue('80596')
  await expect(ticket.getByRole('button', { name: 'Buy / Long', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test("a Binance book row changes nothing, and its price never reaches another venue's ticket", async ({ page }) => {
  await openMarket(page, '/binance/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await panel(page, 'Order book').getByRole('button', { name: /^Bid / }).first().click()
  await expect(ticket.getByRole('textbox')).toHaveCount(0)
  await page
    .getByRole('navigation', { name: 'Venue' })
    .getByRole('link', { name: /^Hyperliquid/ })
    .click()
  await expect(page).toHaveURL(/\/hyperliquid\/BTC/)
  await expect(ticket.getByRole('textbox', { name: 'Price (USDC)' })).toHaveValue('')
})
