import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { fakeDydx } from './dydx'
import { connectWallet, expect, expectAccessible, openMarket, panel, settled, test } from './fixtures'

const SEPOLIA = 11155111

const ONBOARDING = {
  kind: 'sign',
  from: 'alice',
  selected: 'alice',
  chainId: SEPOLIA,
  typedData: {
    domain: { name: 'dYdX Chain', chainId: SEPOLIA },
    primaryType: 'dYdX',
    message: { action: 'dYdX Chain Onboarding' },
  },
}

test('enabling dYdX for a new account asks the wallet twice for the onboarding signature on Sepolia', async ({
  page,
  wallet,
}) => {
  const dydx = await fakeDydx(page, 'testnet')
  await openMarket(page, '/dydx/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await connectWallet(page, ticket.getByRole('button', { name: 'Connect wallet' }))
  await expect(ticket.getByText('Unlock your dYdX key in this tab')).toBeVisible()
  const release = wallet.holdSign(2)
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(ticket.getByRole('button', { name: 'Sign once more in your wallet…' })).toBeDisabled()
  await expect(ticket.getByText('Sign the same request once more')).toBeVisible()
  release()
  await expect(ticket.getByRole('button', { name: /Enable trading|Sign once more/ })).toHaveCount(0)
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeVisible()
  await expect(panel(page, 'Account').getByText('No account on this venue yet. Deposit to start.')).toBeVisible()
  await expectAccessible(page)

  // What dYdX's own frontend, v4-web, asks the wallet to sign to derive the key on testnet, twice for an address with no subaccount.
  expect(wallet.asked()).toEqual([
    { kind: 'connect', account: 'alice' },
    { kind: 'switch-chain', from: 1, to: SEPOLIA },
    ONBOARDING,
    ONBOARDING,
  ])
  const subaccount = expect.stringMatching(/^\/v4\/addresses\/dydx1[0-9a-z]{38}\/subaccountNumber\/0$/)
  expect(dydx.asked).toEqual([subaccount, subaccount])
})

test('dYdX refuses a wallet that signs the onboarding request two ways, and keeps trading off', async ({
  page,
  wallet,
}) => {
  await fakeDydx(page, 'testnet')
  await openMarket(page, '/dydx/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await connectWallet(page, ticket.getByRole('button', { name: 'Connect wallet' }))
  wallet.signUnstably()
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(ticket.getByRole('alert')).toHaveText(
    'Your wallet signed the same request two different ways, so each tab would get a different account. Connect another wallet to trade here.',
  )
  await expect(ticket.getByRole('button', { name: 'Enable trading' })).toBeEnabled()
  await expect(ticket.getByText('Unlock your dYdX key in this tab')).toBeVisible()
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toHaveCount(0)
  expect(wallet.askedFor('sign')).toEqual([ONBOARDING, ONBOARDING])
  await expectAccessible(page)
})

/** A dYdX subaccount holding 0.01 BTC long, in the shape of the indexer's `/addresses/{address}/subaccountNumber/0`. */
const HOLDING = {
  address: 'dydx1',
  subaccountNumber: 0,
  equity: '1000',
  freeCollateral: '960',
  openPerpetualPositions: {
    'BTC-USD': {
      market: 'BTC-USD',
      status: 'OPEN',
      side: 'LONG',
      size: '0.01',
      maxSize: '0.01',
      entryPrice: '80000',
      realizedPnl: '0',
      unrealizedPnl: '0',
    },
  },
}

test('dYdX closes only what fills now and sizes its TP/SL legs', async ({ page, wallet: _wallet }) => {
  await fakeDydx(page, 'testnet', HOLDING)
  await openMarket(page, '/dydx/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await connectWallet(page, ticket.getByRole('button', { name: 'Connect wallet' }))
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  const account = panel(page, 'Account')
  await account.getByRole('button', { name: 'Close', exact: true }).click()
  const ruler = page.getByRole('dialog', { name: /^BTC Long/ })
  await expect(ruler.getByRole('radio', { name: 'Limit' })).toBeVisible()
  await expect(ruler.getByRole('radio', { name: 'Mid' })).toHaveCount(0)
  await ruler.getByRole('radio', { name: 'Limit' }).click()
  await expect(ruler).toContainText('Fills now or not at all, dYdX rests no reduce-only close')

  await ruler.getByRole('radio', { name: 'TP / SL' }).click()
  await expect(ruler).toContainText(/Each closes 0\.01\d* BTC at market, the size held now\./)
  await expect(ruler.getByRole('textbox', { name: 'Take profit return on margin' })).toHaveCount(0)
  await settled(page)
  await expectAccessible(page)
  await page.keyboard.press('Escape')

  await account.getByRole('button', { name: /^Close all/ }).click()
  const batch = page.getByRole('dialog', { name: 'Close positions on dYdX' })
  await expect(batch.getByRole('button', { name: 'Close 1 position at market' })).toBeVisible()
  await expect(batch.getByRole('radio', { name: 'At mid' })).toHaveCount(0)
})

test('a dYdX reduce-only limit that rests shows why on the time in force field', async ({ page, wallet: _wallet }) => {
  await fakeDydx(page, 'testnet')
  await openMarket(page, '/dydx/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await connectWallet(page, ticket.getByRole('button', { name: 'Connect wallet' }))
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeVisible()
  const tif = ticket.getByRole('combobox', { name: 'Time in force' })
  await expect(tif).toHaveAccessibleName('Time in force')
  await ticket.getByRole('checkbox', { name: 'Reduce only' }).check()
  await tif.selectOption({ label: 'Good til canceled' })
  await ticket.getByRole('textbox', { name: 'Price (USD)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await expect(tif).toHaveAccessibleDescription('Reduce-only goes only as IOC on this venue')
  await expect(tif).toHaveAttribute('aria-invalid', 'true')
  await expectAccessible(page)

  await tif.selectOption({ label: 'Immediate or cancel' })
  await expect(tif).toHaveAccessibleDescription('')
  await expect(tif).not.toHaveAttribute('aria-invalid')
})

async function holdingOnDydx(page: Page, held: Parameters<typeof fakeDydx>[3]) {
  await fakeDydx(page, 'testnet', HOLDING, held)
  await openMarket(page, '/dydx/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await connectWallet(page, ticket.getByRole('button', { name: 'Connect wallet' }))
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  const account = panel(page, 'Account')
  await expect(account.getByRole('button', { name: 'Close', exact: true })).toBeVisible()
  return account
}

/** A long-term buy limit resting on BTC-USD, in the shape of the indexer's `/orders`. */
const RESTING = {
  id: 'a',
  clientId: '11',
  clobPairId: '0',
  ticker: 'BTC-USD',
  side: 'BUY',
  size: '0.002',
  totalFilled: '0',
  price: '70000',
  type: 'LIMIT',
  reduceOnly: false,
  orderFlags: '64',
}

test('a dYdX resting order lists with Move and Cancel, and Move says dYdX cancels and places it again', async ({
  page,
  wallet: _wallet,
}) => {
  const account = await holdingOnDydx(page, { orders: [RESTING] })
  await account.getByRole('radio', { name: 'Orders 1' }).click()
  const row = account.getByRole('row').filter({ hasText: '70,000' })
  await expect(row.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible()
  const move = row.getByRole('button', { name: 'Move', exact: true })
  await move.click()
  const movePanel = page.getByRole('dialog', { name: 'Move BTC Buy limit' })
  await expect(movePanel.getByText('dYdX cancels it and places it again')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(movePanel).toHaveCount(0)
  await expect(move).toBeFocused()
})

test.describe('fills', () => {
  test.use({ timezoneId: 'UTC' })

  test('the dYdX Fills tab lists the account recent fills', async ({ page, wallet: _wallet }) => {
    // The dYdX indexer's /fills answer recorded for the history page.
    const recorded = JSON.parse(
      readFileSync(new URL('../packages/trade/src/__fixtures__/history.dydx.json', import.meta.url), 'utf8'),
    ) as { exchanges: { url: string; response: { fills?: unknown[] } }[] }
    const fills = recorded.exchanges.find((exchange) => exchange.url.includes('/fills?'))!.response.fills!
    const account = await holdingOnDydx(page, { fills: fills.slice(0, 2) })
    await account.getByRole('radio', { name: 'Fills' }).click()
    const rows = account.getByRole('row').filter({ has: page.getByRole('cell') })
    // createdAt 2026-02-09T05:22:12.871Z and 2026-02-09T05:22:54.392Z, read in UTC.
    await expect(rows.nth(0).getByRole('cell')).toHaveText(['BTC-USD', 'Buy', '70818', '0.0106', '0', '05:22:12'])
    await expect(rows.nth(1).getByRole('cell')).toHaveText([
      'ETH-USD',
      'Sell',
      '2085.6',
      '0.245',
      '0.255486',
      '05:22:54',
    ])
    await expect(rows).toHaveCount(2)
  })

  test('the dYdX Fills tab says when there are no fills', async ({ page, wallet: _wallet }) => {
    const account = await holdingOnDydx(page, {})
    await account.getByRole('radio', { name: 'Fills' }).click()
    await expect(account.getByText('No fills yet.')).toBeVisible()
    await settled(page)
    await expectAccessible(page)
  })
})
