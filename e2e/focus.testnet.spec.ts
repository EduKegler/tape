import type { Page } from '@playwright/test'
import { connectWallet, deferred, expect, openMarket, panel, test } from './fixtures'
import { fakeHyperliquid, resting } from './hyperliquid'
import type { Answer } from './hyperliquid'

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

async function holdOrder(page: Page) {
  const { hyperliquid, ticket } = await enable(page)
  const answer = deferred<Answer>()
  hyperliquid.exchange = () => answer.promise
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  return { ticket, answer }
}

test('an order sent from the button keeps focus on it while it is on its way', async ({ page, wallet: _wallet }) => {
  const { ticket, answer } = await holdOrder(page)
  await ticket.getByRole('button', { name: /^Buy \/ Long BTC/ }).press('Enter')
  await expect(ticket.getByRole('button', { name: 'Sending…' })).toBeFocused()
  answer.resolve(resting(7))
  await expect(ticket.getByRole('button', { name: /^Buy \/ Long BTC/ })).toBeFocused()
})

test('Enter in a ticket field sends and moves focus to the send button', async ({ page, wallet: _wallet }) => {
  const { ticket, answer } = await holdOrder(page)
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).press('Enter')
  await expect(ticket.getByRole('button', { name: 'Sending…' })).toBeFocused()
  answer.resolve(resting(7))
})
