import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { fakeChains } from './chain'
import { connectWallet, deferred, expect, openMarket, panel, settled, test } from './fixtures'
import { ACCEPTED, fakeHyperliquid, replyOf, resting } from './hyperliquid'
import type { Answer } from './hyperliquid'
import { ACCOUNTS } from './wallet'

const position = (coin: string, szi: string, entryPx: string, positionValue: string) => ({
  type: 'oneWay',
  position: {
    coin,
    szi,
    entryPx,
    positionValue,
    unrealizedPnl: '0.0',
    liquidationPx: null,
    leverage: { type: 'cross', value: 20 },
  },
})
const order = (oid: number, fields: Record<string, unknown>) => ({
  coin: 'BTC',
  side: 'B',
  limitPx: '70000.0',
  sz: '0.002',
  oid,
  timestamp: 0,
  orderType: 'Limit',
  reduceOnly: false,
  isTrigger: false,
  triggerPx: '0.0',
  ...fields,
})

/** Hyperliquid's `clearinghouseState` shape from its API docs, holding `positions`. */
const state = (positions: readonly unknown[]) => ({
  marginSummary: { accountValue: '1000.0', totalNtlPos: '800.0', totalRawUsd: '200.0', totalMarginUsed: '40.0' },
  crossMarginSummary: { accountValue: '1000.0', totalNtlPos: '800.0', totalRawUsd: '200.0', totalMarginUsed: '40.0' },
  crossMaintenanceMarginUsed: '8.0',
  withdrawable: '960.0',
  assetPositions: positions,
  time: 0,
})

const BTC_LONG = position('BTC', '0.01', '80000.0', '800.0')
const RESTING = order(41, {})
const SELLING = order(46, { side: 'A', limitPx: '90000.0' })

const SETUP = new Set(['approveAgent', 'approveBuilderFee'])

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

async function holding(page: Page, positions: readonly unknown[], orders: readonly unknown[]) {
  const hyperliquid = await fakeHyperliquid(page, 'testnet')
  hyperliquid.account = { ...hyperliquid.account, clearinghouseState: state(positions), frontendOpenOrders: orders }
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await connectWallet(page, ticket.getByRole('button', { name: 'Connect wallet' }))
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeVisible()
  const account = panel(page, 'Account')
  await expect(account.getByRole('button', { name: 'Close', exact: true }).first()).toBeVisible()
  return { hyperliquid, account, ticket }
}

/** Answers the next write with `reply` and each account read after it with `after`. */
function onWrite(venue: Awaited<ReturnType<typeof fakeHyperliquid>>, reply: Answer, after: Record<string, unknown>) {
  venue.exchange = (body) => {
    if (SETUP.has(body.action.type)) return ACCEPTED
    venue.account = { ...venue.account, ...after }
    return reply
  }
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

test('the keyboard can scroll the ticket while it sends', async ({ page, wallet: _wallet }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const { ticket, answer } = await holdOrder(page)
  await ticket.getByRole('button', { name: /^Buy \/ Long BTC/ }).press('Enter')
  await expect(ticket.getByRole('button', { name: 'Sending…' })).toBeVisible()
  const scroller = ticket.locator('form > *').first()
  expect(await scroller.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
  const { violations } = await new AxeBuilder({ page })
    .include('form:has(fieldset)')
    .withRules(['scrollable-region-focusable'])
    .analyze()
  expect(violations).toEqual([])
  answer.resolve(resting(7))
})

test('canceling an order moves focus to the Cancel of the row that takes its place', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, account } = await holding(page, [BTC_LONG], [RESTING, SELLING])
  await account.getByRole('radio', { name: 'Orders 2' }).click()
  // Hyperliquid testnet's recorded answer to a cancel that took the order off.
  onWrite(hyperliquid, replyOf('cancel'), { frontendOpenOrders: [SELLING] })
  const row = (price: string) => account.getByRole('row').filter({ hasText: price })
  await row('70,000').getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await expect(row('70,000')).toHaveCount(0)
  await expect(row('90,000').getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
})

test('canceling the last order moves focus to the Orders tab', async ({ page, wallet: _wallet }) => {
  const { hyperliquid, account } = await holding(page, [BTC_LONG], [RESTING])
  await account.getByRole('radio', { name: 'Orders 1' }).click()
  onWrite(hyperliquid, replyOf('cancel'), { frontendOpenOrders: [] })
  await account.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await expect(account.getByText('No open orders.')).toBeVisible()
  await expect(account.getByRole('radio', { name: /^Orders/ })).toBeFocused()
})

test('closing a whole position moves focus to the Positions tab', async ({ page, wallet: _wallet }) => {
  const { hyperliquid, account } = await holding(page, [BTC_LONG], [])
  await account.getByRole('button', { name: 'Close', exact: true }).press('Enter')
  const close = page.getByRole('dialog', { name: /^BTC Long/ })
  // Hyperliquid testnet's recorded fill of a close.
  onWrite(hyperliquid, replyOf('close'), { clearinghouseState: state([]) })
  await close.getByRole('button', { name: 'Close 0.01000 BTC at market' }).press('Enter')
  await expect(account.getByText('No open positions.')).toBeVisible()
  await expect(account.getByRole('radio', { name: /^Positions/ })).toBeFocused()
})

test('a revoke Hyperliquid refuses puts focus back on the revoke button', async ({ page, wallet: _wallet }) => {
  const { hyperliquid, account } = await holding(page, [BTC_LONG], [RESTING])
  hyperliquid.exchange = () => ({ json: { status: 'err', response: 'User has pending agent removal' } })
  await account.getByRole('button', { name: 'Revoke trading key' }).press('Enter')
  await account.getByRole('button', { name: 'Revoke key' }).press('Enter')
  await expect(account.getByRole('alert')).toContainText('Not revoked.')
  await expect(account.getByRole('button', { name: 'Revoke trading key' })).toBeFocused()
})

test('a revoke that goes through moves focus to the account tab', async ({ page, wallet: _wallet }) => {
  const { account, ticket } = await holding(page, [BTC_LONG], [RESTING])
  await account.getByRole('button', { name: 'Revoke trading key' }).press('Enter')
  await account.getByRole('button', { name: 'Revoke key' }).press('Enter')
  await expect(ticket.getByRole('button', { name: 'Enable trading' })).toBeVisible()
  await expect(account.getByRole('radio', { name: /^Positions/ })).toBeFocused()
})

test('the Max button in the withdraw dialog is a 24 px target', async ({ page, wallet: _wallet }) => {
  const hyperliquid = await fakeHyperliquid(page, 'testnet')
  const summary = { accountValue: '50.0', totalNtlPos: '0.0', totalRawUsd: '50.0', totalMarginUsed: '0.0' }
  hyperliquid.account.clearinghouseState = {
    marginSummary: summary,
    crossMarginSummary: summary,
    crossMaintenanceMarginUsed: '0.0',
    withdrawable: '50.0',
    assetPositions: [],
    time: 0,
  }
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await connectWallet(page, panel(page, 'Order ticket').getByRole('button', { name: 'Connect wallet' }))
  await panel(page, 'Account').getByRole('button', { name: 'Withdraw', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Withdraw USDC from Hyperliquid perps' })
  await expect(dialog.getByRole('button', { name: /^Max / })).toBeVisible()
  await settled(page)
  const { violations } = await new AxeBuilder({ page }).include('[role="dialog"]').withRules(['target-size']).analyze()
  expect(violations).toEqual([])
})

test('the Max button in the deposit dialog is a 24 px target', async ({ page, wallet: _wallet }) => {
  // Hyperliquid's testnet bridge takes this USDC on Arbitrum Sepolia, from Hyperliquid's bridge docs.
  const arbitrumSepolia = 421614
  const bridgeUsdc = '0x1baAbB04529D43a73232B713C0FE471f7c7334d5'
  await fakeHyperliquid(page, 'testnet')
  const chains = await fakeChains(page, 'testnet')
  chains.fund(arbitrumSepolia, ACCOUNTS.alice, { native: 10n ** 16n, tokens: { [bridgeUsdc]: 50_000_000n } })
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await connectWallet(page, panel(page, 'Order ticket').getByRole('button', { name: 'Connect wallet' }))
  await panel(page, 'Account').getByRole('button', { name: 'Deposit', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Deposit USDC to Hyperliquid perps' })
  await expect(dialog.getByRole('button', { name: /^Max / })).toBeVisible()
  await settled(page)
  const { violations } = await new AxeBuilder({ page }).include('[role="dialog"]').withRules(['target-size']).analyze()
  expect(violations).toEqual([])
})

test('typing or an arrow on the closed network picker asks the wallet for nothing', async ({ page, wallet }) => {
  await fakeHyperliquid(page, 'testnet')
  await fakeChains(page, 'testnet')
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const banner = page.getByRole('banner')
  await connectWallet(page, banner.getByRole('button', { name: 'Connect', exact: true }))
  const network = banner.getByRole('combobox', { name: 'Network' })
  await network.focus()
  await page.keyboard.press('s')
  await page.keyboard.press('ArrowDown')
  await page.getByRole('option', { name: 'Arbitrum Sepolia' }).press('Enter')
  await expect.poll(() => wallet.askedFor('add-chain').map((ask) => ask.to)).toContain(421614)
  expect(wallet.askedFor('add-chain').map((ask) => ask.to)).toEqual([421614])
  expect(wallet.askedFor('switch-chain')).toEqual([])
})
