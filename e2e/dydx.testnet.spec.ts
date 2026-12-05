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
