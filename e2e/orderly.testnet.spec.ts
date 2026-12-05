import type { Page } from '@playwright/test'
import { recordedWrite } from '@tape/trade/fixtures'
import { connectWallet, expect, expectAccessible, openMarket, panel, test } from './fixtures'
import { fakeOrderly, recordedAccount, recordedReply, trades } from './orderly'
import { ACCOUNTS } from './wallet'

const ARBITRUM_SEPOLIA = 421614
/** Orderly's EIP-712 domain on testnet and its public testnet broker, from Orderly's account docs. */
const DOMAIN = {
  name: 'Orderly',
  version: '1',
  chainId: ARBITRUM_SEPOLIA,
  verifyingContract: '0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC',
}
const BROKER = 'demo'

async function enable(page: Page) {
  const orderly = await fakeOrderly(page, 'testnet')
  await openMarket(page, '/orderly/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await connectWallet(page, ticket.getByRole('button', { name: 'Connect wallet' }))
  await expect(ticket.getByText('Register an Orderly account')).toBeVisible()
  await expectAccessible(page)
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(ticket.getByRole('button', { name: 'Enable trading' })).toHaveCount(0)
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeVisible()
  return { orderly, ticket }
}

test('enabling Orderly registers the account and adds a key that cannot withdraw', async ({ page, wallet }) => {
  const { orderly } = await enable(page)
  await expect(panel(page, 'Account').getByText('No account on this venue yet. Deposit to start.')).toBeVisible()
  await expectAccessible(page)

  const [connect, toArbitrum, registration, addKey, ...more] = wallet.asked()
  expect(more).toEqual([])
  expect([connect, toArbitrum]).toEqual([
    { kind: 'connect', account: 'alice' },
    { kind: 'add-chain', from: 1, to: ARBITRUM_SEPOLIA },
  ])
  expect(registration).toEqual({
    kind: 'sign',
    from: 'alice',
    selected: 'alice',
    chainId: ARBITRUM_SEPOLIA,
    typedData: {
      domain: DOMAIN,
      primaryType: 'Registration',
      message: {
        brokerId: BROKER,
        chainId: ARBITRUM_SEPOLIA,
        timestamp: expect.any(Number),
        registrationNonce: orderly.nonce,
      },
    },
  })
  // Orderly's scopes: `trading` places orders and `asset` withdraws, so a key Tape adds never carries `asset`.
  expect(addKey).toEqual({
    kind: 'sign',
    from: 'alice',
    selected: 'alice',
    chainId: ARBITRUM_SEPOLIA,
    typedData: {
      domain: DOMAIN,
      primaryType: 'AddOrderlyKey',
      message: {
        brokerId: BROKER,
        chainId: ARBITRUM_SEPOLIA,
        orderlyKey: expect.stringMatching(/^ed25519:[1-9A-HJ-NP-Za-km-z]+$/),
        scope: 'read,trading',
        timestamp: expect.any(Number),
        expiration: expect.any(Number),
      },
    },
  })
  const signed = [registration, addKey].map((ask) => (ask?.kind === 'sign' ? ask.typedData.message : null))
  expect(orderly.sent).toEqual([
    {
      method: 'POST',
      path: '/v1/register_account',
      body: { message: signed[0], signature: expect.any(String), userAddress: ACCOUNTS.alice.toLowerCase() },
    },
    {
      method: 'POST',
      path: '/v1/orderly_key',
      body: { message: signed[1], signature: expect.any(String), userAddress: ACCOUNTS.alice.toLowerCase() },
    },
  ])
})

test('an Orderly limit order goes out with the side, price and size the ticket shows', async ({
  page,
  wallet: _wallet,
}) => {
  const { orderly, ticket } = await enable(page)
  await ticket.getByRole('button', { name: 'Sell / Short', exact: true }).click()
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('90000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  const price = await ticket.getByRole('textbox', { name: 'Price (USDC)' }).inputValue()
  const size = await ticket.getByRole('textbox', { name: 'Size (BTC)' }).inputValue()

  await ticket.getByRole('button', { name: 'Sell / Short BTC' }).click()
  await expect(ticket.getByRole('status')).toHaveText('Order accepted. Order 5')
  await expectAccessible(page)
  // Orderly's create-order fields. A good-til-canceled limit is LIMIT.
  expect(orderly.sent.filter((write) => write.path === '/v1/order').map((write) => write.body)).toEqual([
    {
      symbol: 'PERP_BTC_USDC',
      client_order_id: expect.stringMatching(/^0x[0-9a-f]{32}$/),
      order_type: 'LIMIT',
      order_price: Number(price),
      order_quantity: Number(size),
      side: 'SELL',
      reduce_only: false,
    },
  ])
})

test('a setup step already done reads done in text', async ({ page, wallet: _wallet }) => {
  const orderly = await fakeOrderly(page, 'testnet')
  orderly.registered.value = true
  await openMarket(page, '/orderly/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await connectWallet(page, ticket.getByRole('button', { name: 'Connect wallet' }))
  const steps = ticket.getByRole('listitem')
  await expect(steps).toHaveText(['Register an Orderly account, done', 'Add a trading key'])
})

/** Connects alice to an Orderly account already registered, which answers its reads as `read` recorded them. */
async function holding(page: Page, read: string) {
  const orderly = await fakeOrderly(page, 'testnet')
  orderly.registered.value = true
  orderly.account = recordedAccount(read)
  await openMarket(page, '/orderly/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await connectWallet(page, ticket.getByRole('button', { name: 'Connect wallet' }))
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeVisible()
  const account = panel(page, 'Account')
  await expect(account.getByRole('button', { name: 'Close', exact: true })).toBeVisible()
  return { orderly, account }
}

/** Answers the next write with what Orderly testnet answered in case `write`, and each read after it as in `after`. */
function onWrite(orderly: Awaited<ReturnType<typeof fakeOrderly>>, write: string, after: string) {
  orderly.answer = () => {
    orderly.account = recordedAccount(after)
    return recordedReply(write)
  }
}

/** The body Tape sent in case `name` on Orderly testnet, with the client order id each send draws anew. */
const recordedBody = (name: string) => ({
  ...(recordedWrite('orderly', name).exchanges.at(-1)!.request as Record<string, unknown>),
  client_order_id: expect.stringMatching(/^0x[0-9a-f]{32}$/),
})

test('a take profit set on an Orderly position goes out for the whole position and reads back armed', async ({
  page,
  wallet: _wallet,
}) => {
  // Orderly testnet's recorded long of 0.0004 BTC, with one buy limit and no take profit or stop loss.
  const { orderly, account } = await holding(page, 'accountOpen')
  onWrite(orderly, 'takeProfit', 'accountHeld')
  await account.getByRole('button', { name: 'Add TP/SL to PERP_BTC_USDC' }).click()
  const ruler = page.getByRole('dialog', { name: /^BTC Long/ })
  await ruler.getByRole('textbox', { name: 'Take profit price' }).fill('90000')
  await ruler.getByRole('button', { name: 'Set TP 90,000.0' }).click()
  await expect.poll(() => trades(orderly.sent).length).toBe(1)
  // The same take profit, at 90,000, that Orderly testnet took in the recording.
  expect(trades(orderly.sent)).toEqual([{ method: 'POST', path: '/v1/algo/order', body: recordedBody('takeProfit') }])
  await expect(ruler.getByRole('status')).toHaveText('Take profit at 90,000')

  await expect(
    account.getByRole('button', { name: 'PERP_BTC_USDC take profit and stop loss 90,000.0 / —' }),
  ).toBeVisible()
  await expect(ruler.getByText(/^Armed 90,000\.0/)).toBeVisible()
})

test('cancel on an Orderly order row sends one cancel for that order and the list reads without it', async ({
  page,
  wallet: _wallet,
}) => {
  // Orderly testnet's recorded long with its buy limit at 30,055.7 and its take profit at 90,000.
  const { orderly, account } = await holding(page, 'accountHeld')
  await account.getByRole('radio', { name: 'Orders 2' }).click()
  onWrite(orderly, 'cancel', 'accountAfterCancel')
  await account
    .getByRole('row')
    .filter({ hasText: '30,055.7' })
    .getByRole('button', { name: 'Cancel', exact: true })
    .click()
  await expect.poll(() => trades(orderly.sent).length).toBe(1)
  // Order 4007244501 is the buy limit in the recorded read.
  expect(trades(orderly.sent)).toEqual([
    { method: 'DELETE', path: '/v1/order?order_id=4007244501&symbol=PERP_BTC_USDC', body: null },
  ])
  await expect(account.getByRole('status')).toHaveText('Canceled')

  await expect(account.getByRole('radio', { name: 'Orders 1' })).toBeVisible()
  await expect(account.getByRole('row').filter({ hasText: '30,055.7' })).toHaveCount(0)
  await expect(account.getByRole('row').filter({ hasText: '90,000.0 trigger' })).toBeVisible()
})

test('closing an Orderly position at market sends one reduce-only IOC and the table reads it gone', async ({
  page,
  wallet: _wallet,
}) => {
  // Orderly testnet's recorded long of 0.0004 BTC, with its take profit at 90,000.
  const { orderly, account } = await holding(page, 'accountAfterCancel')
  await account.getByRole('button', { name: 'Close', exact: true }).click()
  const close = page.getByRole('dialog', { name: /^BTC Long/ })
  await expect(close.getByRole('radio', { name: 'All' })).toBeChecked()
  await expect(close.getByRole('radio', { name: 'Market' })).toBeChecked()
  // Orderly testnet's recorded answer to a reduce-only IOC sell of 0.0004 BTC, and its read after.
  onWrite(orderly, 'close', 'accountAfterClose')
  await close.getByRole('button', { name: 'Close 0.00040 BTC at market' }).click()
  await expect.poll(() => trades(orderly.sent).length).toBe(1)
  expect(trades(orderly.sent)).toEqual([
    {
      method: 'POST',
      path: '/v1/order',
      body: {
        symbol: 'PERP_BTC_USDC',
        client_order_id: expect.stringMatching(/^0x[0-9a-f]{32}$/),
        order_type: 'IOC',
        order_price: expect.any(Number),
        order_quantity: 0.0004,
        side: 'SELL',
        reduce_only: true,
      },
    },
  ])
  // A market sell crosses the fake book's best bid, 79,800.1.
  const [sell] = trades(orderly.sent)
  expect((sell?.body as { order_price: number }).order_price).toBeLessThan(79800.1)
  // The popover leaves with the position, so the read after the close is what shows.
  await expect(account.getByText('No open positions.')).toBeVisible()
})
