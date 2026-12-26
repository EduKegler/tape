import { encodeFunctionData, erc20Abi } from 'viem'
import type { Page } from '@playwright/test'
import { fakeChains } from './chain'
import { washedText } from './contrast'
import { connectWallet, expect, expectAccessible, openMarket, panel, settled, test } from './fixtures'
import { fakeHyperliquid } from './hyperliquid'
import { LIVE_REGION } from './live'
import { RECORDED_AT } from './replay/clock'
import { ACCOUNTS } from './wallet'

/** Hyperliquid's testnet bridge and the USDC it takes on Arbitrum Sepolia, from Hyperliquid's bridge docs. */
const ARBITRUM_SEPOLIA = 421614
const BRIDGE_USDC = '0x1baAbB04529D43a73232B713C0FE471f7c7334d5'
const BRIDGE = '0x08cfc1B6b2dCF36A1480b99353A354AA8AC56f89'

type Chains = Awaited<ReturnType<typeof fakeChains>>

/** A 10 USDC bridge deposit as Tape stores it, sent at the recording's time. */
const stored = (fields: Record<string, unknown>) => ({
  chainId: ARBITRUM_SEPOLIA,
  amount: '10000000',
  fee: { expected: '0', max: '0' },
  hash: `0x${'ab'.repeat(32)}`,
  sentAt: RECORDED_AT,
  gasPaid: null,
  outcome: null,
  ...fields,
})

/** Stores these deposits before the first load only, so a reload or another tab finds what the app wrote since. */
const seedDeposits = (page: Page, records: readonly object[]) =>
  page.addInitScript(
    ([key, value]) => {
      if (localStorage.getItem(key!) === null) localStorage.setItem(key!, value!)
    },
    [`tape:trade:v1:hyperliquid:testnet:${ACCOUNTS.alice.toLowerCase()}:deposits`, JSON.stringify(records)],
  )

/** `prepare` changes the chains before the form reads them. */
async function openDeposit(page: Page, prepare: (chains: Chains) => void = () => {}) {
  const hyperliquid = await fakeHyperliquid(page, 'testnet')
  const chains = await fakeChains(page, 'testnet')
  chains.fund(ARBITRUM_SEPOLIA, ACCOUNTS.alice, { native: 10n ** 16n, tokens: { [BRIDGE_USDC]: 50_000_000n } })
  prepare(chains)
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await connectWallet(page, panel(page, 'Order ticket').getByRole('button', { name: 'Connect wallet' }))
  await panel(page, 'Account').getByRole('button', { name: 'Deposit', exact: true }).click()
  await settled(page)
  const dialog = page.getByRole('dialog', { name: 'Deposit USDC to Hyperliquid perps' })
  return { dialog, chains, hyperliquid, amount: dialog.getByRole('textbox', { name: 'Amount' }) }
}

test('the deposit form stops an amount the bridge keeps or the wallet lacks', async ({ page, wallet }) => {
  const { dialog, chains, amount } = await openDeposit(page)
  await expect(dialog.getByRole('combobox', { name: 'From' })).toContainText('Arbitrum Sepolia · 50 USDC')

  await expectAccessible(page)
  await amount.fill('3')
  await expect(dialog.locator('dt:text-is("You receive") + dd')).toHaveText('Nothing, under the minimum')
  await expect(dialog.getByRole('alert')).toHaveText(
    'Deposits under 5 USDC on this route are kept and never credited. Send at least 5.',
  )
  await expect(dialog.getByRole('button', { name: 'Deposit 3 USDC from Arbitrum Sepolia' })).toBeDisabled()

  await amount.fill('60')
  await expect(dialog.getByRole('alert')).toHaveText('The wallet has 50 USDC on Arbitrum Sepolia.')
  await expect(dialog.getByRole('button', { name: 'Deposit 60 USDC from Arbitrum Sepolia' })).toBeDisabled()

  await amount.fill('10')
  await expect(dialog.getByRole('definition')).toHaveText([
    'Arbitrum Sepolia → Hyperliquid bridge on Arbitrum → Hyperliquid perps',
    '0xf39f…2266, the same address',
    'None',
    '10 USDC',
    // The address has no Hyperliquid account yet, so there is no balance to add to.
    '—',
    // 60,000 gas at viem's max fee: a 1 gwei base fee times its 1.2 headroom, plus the 0.1 gwei tip.
    'About 0.000078 ETH on Arbitrum Sepolia',
    'Under a minute, at most 10 min',
    'Once, for the deposit',
  ])
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' })).toBeEnabled()
  await expectAccessible(page)
  expect(wallet.askedFor('send')).toEqual([])
  expect(chains.unanswered()).toEqual([])
})

test('a wallet short of gas sees what the deposit needs and nothing is sent', async ({ page, wallet }) => {
  const { dialog, chains, amount } = await openDeposit(page, (fake) =>
    fake.fund(ARBITRUM_SEPOLIA, ACCOUNTS.alice, { native: 10n ** 13n, tokens: { [BRIDGE_USDC]: 50_000_000n } }),
  )
  await amount.fill('10')
  // 60,000 gas at viem's max fee: a 1 gwei base fee times its 1.2 headroom, plus the 0.1 gwei tip. 10^13 wei is 0.00001 ETH.
  await expect(dialog.getByRole('alert')).toHaveText(
    'Gas needs about 0.000078 ETH on Arbitrum Sepolia. The wallet has 0.00001 ETH.',
  )
  await expect(dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' })).toBeDisabled()
  await expectAccessible(page)
  expect(wallet.askedFor('send')).toEqual([])
  expect(chains.unanswered()).toEqual([])
})

test('a contract address is told to deposit from a regular wallet', async ({ page, wallet }) => {
  const { dialog, chains, amount } = await openDeposit(page, (fake) =>
    fake.code(ARBITRUM_SEPOLIA, ACCOUNTS.alice, '0x6080'),
  )
  await amount.fill('10')
  await expect(dialog.getByRole('alert')).toHaveText(
    'This address is a contract on Arbitrum Sepolia. The venue credits the same address, and a contract wallet cannot sign there. Deposit from a regular wallet.',
  )
  await expect(dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' })).toBeDisabled()
  expect(wallet.askedFor('send')).toEqual([])
  expect(chains.unanswered()).toEqual([])
})

test('an address delegated under EIP-7702 deposits like a regular wallet', async ({ page, wallet }) => {
  // EIP-7702 sets the code of a delegating account to 0xef0100 followed by the delegate's address.
  const { dialog, chains, amount } = await openDeposit(page, (fake) =>
    fake.code(ARBITRUM_SEPOLIA, ACCOUNTS.alice, `0xef0100${'11'.repeat(20)}`),
  )
  await amount.fill('10')
  await expect(dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' })).toBeEnabled()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  expect(wallet.askedFor('send')).toEqual([])
  expect(chains.unanswered()).toEqual([])
})

test('a deposit the chain would revert says why and sends nothing', async ({ page, wallet }) => {
  const { dialog, chains, amount } = await openDeposit(page, (fake) =>
    fake.rejectEstimates('ERC20: transfer amount exceeds balance'),
  )
  await amount.fill('10')
  await expect(dialog.getByRole('alert')).toHaveText(
    'Arbitrum Sepolia would reject this transaction: ERC20: transfer amount exceeds balance. Nothing was sent.',
  )
  await expect(dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' })).toBeDisabled()
  await expectAccessible(page)
  expect(wallet.askedFor('send')).toEqual([])
  expect(chains.unanswered()).toEqual([])
})

test('a wallet that refuses the deposit gets the bridge transfer and nothing is sent', async ({ page, wallet }) => {
  const { dialog, chains, amount } = await openDeposit(page)
  await amount.fill('10')
  await dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' }).click()

  await expect(dialog.getByRole('alert')).toHaveText('You declined in the wallet. Nothing was sent.')
  await expect(dialog.getByRole('region', { name: 'Recent deposits' })).toHaveCount(0)
  await expectAccessible(page)
  expect(wallet.asked()).toEqual([
    { kind: 'connect', account: 'alice' },
    { kind: 'add-chain', from: 1, to: ARBITRUM_SEPOLIA },
    {
      kind: 'send',
      from: 'alice',
      chainId: ARBITRUM_SEPOLIA,
      tx: {
        to: BRIDGE_USDC,
        data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [BRIDGE, 10_000_000n] }),
        value: 0n,
        chainId: ARBITRUM_SEPOLIA,
      },
    },
  ])
  expect(chains.unanswered()).toEqual([])
})

test('a wallet that declines adding Arbitrum Sepolia is asked for no deposit', async ({ page, wallet }) => {
  const { dialog, chains, amount } = await openDeposit(page)
  await amount.fill('10')
  wallet.rejectNextSwitch()
  await dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('You declined in the wallet. Nothing was sent.')
  await expect(dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' })).toBeEnabled()
  expect(wallet.asked()).toEqual([{ kind: 'connect', account: 'alice' }])
  expect(chains.unanswered()).toEqual([])
})

test('a deposit clicked offline goes to the wallet at once, not when the network returns', async ({
  page,
  context,
  wallet,
}) => {
  wallet.holdSends()
  const { dialog, amount } = await openDeposit(page)
  await amount.fill('10')
  const deposit = dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' })
  await expect(deposit).toBeEnabled()
  await context.setOffline(true)
  await deposit.click()

  await expect(dialog.getByRole('button', { name: 'Waiting for Test Wallet…' })).toBeDisabled()
  await expect.poll(() => wallet.askedFor('send')).toHaveLength(1)
  await context.setOffline(false)
  wallet.rejectSend()
  await expect(dialog.getByRole('alert')).toHaveText('You declined in the wallet. Nothing was sent.')
  expect(wallet.askedFor('send')).toHaveLength(1)
})

test('three clicks in one tick ask the wallet for one deposit', async ({ page, wallet }) => {
  const { dialog, amount } = await openDeposit(page)
  await amount.fill('10')
  const deposit = dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' })
  await expect(deposit).toBeEnabled()
  await deposit.evaluate((button: HTMLButtonElement) => {
    button.click()
    button.click()
    button.click()
  })

  await expect(dialog.getByRole('alert')).toHaveText('You declined in the wallet. Nothing was sent.')
  expect(wallet.askedFor('send')).toHaveLength(1)
})

test('the deposit dialog starts on the amount, keeps Tab inside, and Escape gives the focus back', async ({
  page,
  wallet: _wallet,
}) => {
  const { dialog, amount } = await openDeposit(page)
  await expect(amount).toBeFocused()
  const insideDialog = () => page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null)
  for (const key of [...Array<string>(12).fill('Tab'), ...Array<string>(12).fill('Shift+Tab')]) {
    await page.keyboard.press(key)
    await expect.poll(insideDialog).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(panel(page, 'Account').getByRole('button', { name: 'Deposit' })).toBeFocused()
})

const SENT = `0x${'cd'.repeat(32)}` as const

test('Escape and close keep the amount, and while the wallet signs only close leaves, keeping the deposit', async ({
  page,
  wallet,
}) => {
  wallet.holdSends()
  const { dialog, amount } = await openDeposit(page)
  const account = panel(page, 'Account')
  await amount.fill('10')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await account.getByRole('button', { name: 'Deposit', exact: true }).click()
  await expect(amount).toHaveValue('10')

  await dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' }).click()
  await expect(dialog.getByRole('status')).toHaveText(
    'Confirm the deposit in Test Wallet. Esc stays here until the wallet answers, and closing keeps this deposit.',
  )
  await page.keyboard.press('Escape')
  await page.mouse.click(4, 4)
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Waiting for Test Wallet…' })).toBeDisabled()
  await expectAccessible(page)

  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()
  wallet.answerSend(SENT)
  await expect(account.getByRole('button', { name: 'Depositing 10 USDC confirming' })).toBeVisible()
})

test('a sent deposit lets the trader leave, waits beside Deposit, and Deposit opens the form again', async ({
  page,
  wallet,
}) => {
  wallet.holdSends()
  const { dialog, chains, hyperliquid, amount } = await openDeposit(page)
  const account = panel(page, 'Account')
  await amount.fill('10')
  await dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' }).click()
  await expect(dialog.getByRole('button', { name: 'Waiting for Test Wallet…' })).toBeDisabled()
  chains.mine(SENT)
  wallet.answerSend(SENT)

  const slip = dialog.getByRole('region', { name: 'Deposit slip' })
  const answers = slip.getByRole('list', { name: 'Answers' }).getByRole('listitem')
  await expect(answers).toHaveText([
    /^Sent from Arbitrum Sepolia[\d:]{8}/,
    /^Confirmed on Arbitrum Sepolia[\d:]{8}$/,
    /^Credit due in0:\d\dWaiting for Hyperliquid to credit the bridge deposit$/,
  ])
  await expect(slip.locator(LIVE_REGION).filter({ hasText: /^Credit due in/ })).toHaveText('Credit due in')
  await expect(dialog.getByRole('button', { name: 'Close and keep trading' })).toBeFocused()
  await expectAccessible(page)

  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  const trail = account.getByRole('button', { name: /^Depositing 10 USDC 0:\d\d$/ })
  await expect(trail).toBeFocused()

  await page.reload()
  await expect(trail).toBeVisible()

  // Hyperliquid's ledger names a bridge deposit by the Arbitrum transaction hash.
  hyperliquid.account.userNonFundingLedgerUpdates = [
    { time: RECORDED_AT + 30_000, hash: SENT, delta: { type: 'deposit', usdc: '10.0' } },
  ]
  await page.clock.fastForward(5_000)
  const credited = account.getByRole('button', { name: 'Credited 10 USDC' })
  await credited.click()
  await expect(slip.getByRole('definition').last()).toHaveText('10 USDC')
  await expect(answers.nth(2)).toHaveText(/^Credited 10 USDC[\d:]{8}$/)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(credited).toHaveCount(0)

  await account.getByRole('button', { name: 'Deposit', exact: true }).click()
  await expect(amount).toBeFocused()
  await expect(amount).toHaveValue('')
  await expect(dialog.getByRole('region', { name: 'Recent deposits' }).getByRole('button')).toHaveText(
    /^10 USDC · Arbitrum Sepolia · [\d:]{8}Credited$/,
  )
})

test('a deposit the chain reverts says so, and that the USDC stayed', async ({ page, wallet }) => {
  wallet.holdSends()
  const { dialog, chains, amount } = await openDeposit(page)
  await amount.fill('10')
  await dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' }).click()
  await expect(dialog.getByRole('button', { name: 'Waiting for Test Wallet…' })).toBeDisabled()
  chains.mine(SENT, 'reverted')
  wallet.answerSend(SENT)

  const slip = dialog.getByRole('region', { name: 'Deposit slip' })
  await expect(slip.getByRole('alert')).toHaveText(
    'Reverted on Arbitrum Sepolia. The USDC stayed in the wallet.The gas was spent.',
  )
  await expect(slip.locator('dt:text-is("You receive") + dd')).toHaveText('Nothing')
  await expect(dialog.getByRole('region', { name: 'Deposits' }).getByRole('button')).toHaveText(
    /^10 USDC · Arbitrum Sepolia · [\d:]{8}Reverted$/,
  )

  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toBeHidden()
  const account = panel(page, 'Account')
  await expect(account.getByRole('button', { name: 'Deposit', exact: true })).toBeVisible()
  await expect(account.getByRole('button', { name: 'Deposit of 10 USDC reverted' })).toHaveCount(0)
  expect(chains.unanswered()).toEqual([])
})

test('a reverted deposit not yet seen waits beside Deposit until its receipt is opened', async ({ page, wallet }) => {
  await seedDeposits(page, [stored({ gasPaid: '1', outcome: { stage: 'reverted' }, seen: false })])
  const { dialog, chains } = await openDeposit(page)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  const account = panel(page, 'Account')
  const trail = account.getByRole('button', { name: 'Deposit of 10 USDC reverted' })
  await trail.click()

  await expect(dialog.getByRole('region', { name: 'Deposit slip' }).getByRole('alert')).toHaveText(
    'Reverted on Arbitrum Sepolia. The USDC stayed in the wallet.The gas was spent.',
  )
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(trail).toHaveCount(0)

  await page.reload()
  await expect(account.getByRole('button', { name: 'Deposit', exact: true })).toBeVisible()
  await expect(trail).toHaveCount(0)
  expect(wallet.askedFor('send')).toEqual([])
  expect(chains.unanswered()).toEqual([])
})

test('a deposit the wallet replaced with another transaction says nothing was deposited', async ({ page, wallet }) => {
  wallet.holdSends()
  const { dialog, chains, amount } = await openDeposit(page)
  await amount.fill('10')
  await dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' }).click()
  await expect(dialog.getByRole('button', { name: 'Waiting for Test Wallet…' })).toBeDisabled()
  chains.replace(SENT, `0x${'ef'.repeat(32)}`, 'replaced')
  wallet.answerSend(SENT)

  const slip = dialog.getByRole('region', { name: 'Deposit slip' })
  await expect(slip.getByRole('alert')).toHaveText(
    'The wallet replaced this transaction on Arbitrum Sepolia. Nothing was deposited.Check the wallet’s activity before you deposit again.',
  )
  await expect(dialog.getByRole('region', { name: 'Deposits' }).getByRole('button')).toHaveText(
    /^10 USDC · Arbitrum Sepolia · [\d:]{8}Replaced$/,
  )
  expect(chains.unanswered()).toEqual([])
})

test("a deposit not confirmed past the route's worst time reads Late", async ({ page, wallet }) => {
  // The bridge route takes at most 10 min, and the chain never mines this transaction.
  await seedDeposits(page, [stored({ sentAt: RECORDED_AT - 11 * 60_000, seen: false })])
  const { dialog, chains } = await openDeposit(page)
  await expect(dialog.getByRole('region', { name: 'Recent deposits' }).getByRole('button')).toHaveText(
    /^10 USDC · Arbitrum Sepolia · [\d:]{8}Late$/,
  )
  await page.keyboard.press('Escape')
  const trail = panel(page, 'Account').getByRole('button', { name: 'Depositing 10 USDC late' })
  await trail.click()

  await expect(dialog.getByRole('region', { name: 'Deposit slip' }).getByRole('alert')).toHaveText(
    'Not confirmed after 10 min, longer than this route takes.Arbitrum Sepolia has not confirmed the transaction yet. Check it in the explorer before sending again.',
  )
  await settled(page)
  await expectAccessible(page)
  expect(wallet.askedFor('send')).toEqual([])
  expect(chains.unanswered()).toEqual([])
})

test('a replaced deposit not yet seen says nothing was deposited', async ({ page, wallet }) => {
  await seedDeposits(page, [stored({ outcome: { stage: 'replaced' }, seen: false })])
  const { dialog, chains } = await openDeposit(page)
  await expect(dialog.getByRole('region', { name: 'Recent deposits' }).getByRole('button')).toHaveText(
    /^10 USDC · Arbitrum Sepolia · [\d:]{8}Replaced$/,
  )
  await page.keyboard.press('Escape')
  await panel(page, 'Account').getByRole('button', { name: 'Deposit of 10 USDC replaced' }).click()

  await expect(dialog.getByRole('region', { name: 'Deposit slip' }).getByRole('alert')).toHaveText(
    'The wallet replaced this transaction on Arbitrum Sepolia. Nothing was deposited.Check the wallet’s activity before you deposit again.',
  )
  expect(wallet.askedFor('send')).toEqual([])
  expect(chains.unanswered()).toEqual([])
})

test('several deposits at once read as a count beside Deposit', async ({ page, wallet }) => {
  // The one in flight was sent 2 min ago: past the route's typical minute, so due, and short of its 10 min worst.
  await seedDeposits(page, [
    stored({
      hash: `0x${'c1'.repeat(32)}`,
      sentAt: RECORDED_AT - 5 * 60_000,
      gasPaid: '1',
      outcome: { stage: 'credited', amount: '10000000', at: RECORDED_AT - 4 * 60_000, receipt: `0x${'c1'.repeat(32)}` },
      seen: false,
    }),
    stored({ hash: `0x${'d1'.repeat(32)}`, sentAt: RECORDED_AT - 2 * 60_000, gasPaid: '1', seen: false }),
  ])
  const { dialog, chains } = await openDeposit(page)
  await expect(dialog.getByRole('region', { name: 'Recent deposits' }).getByRole('button')).toHaveText([
    /^10 USDC · Arbitrum Sepolia · [\d:]{8}Credited$/,
    /^10 USDC · Arbitrum Sepolia · [\d:]{8}In progress$/,
  ])
  await page.keyboard.press('Escape')
  await expect(panel(page, 'Account').getByRole('button', { name: '2 deposits due' })).toBeVisible()
  expect(wallet.askedFor('send')).toEqual([])
  expect(chains.unanswered()).toEqual([])
})

test('a sped up deposit follows the new hash to the credit', async ({ page, wallet }) => {
  const spedUp = `0x${'ef'.repeat(32)}` as const
  wallet.holdSends()
  const { dialog, chains, hyperliquid, amount } = await openDeposit(page)
  hyperliquid.account.userNonFundingLedgerUpdates = []
  await amount.fill('10')
  await dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' }).click()
  await expect(dialog.getByRole('button', { name: 'Waiting for Test Wallet…' })).toBeDisabled()
  chains.replace(SENT, spedUp, 'repriced')
  wallet.answerSend(SENT)

  const slip = dialog.getByRole('region', { name: 'Deposit slip' })
  await expect(slip.getByRole('link', { name: /0xefef…efef \(opens in a new tab\)$/ })).toBeVisible()
  const answers = slip.getByRole('list', { name: 'Answers' })
  await expect(answers.getByRole('listitem').last()).toHaveText(/^Credit due in/)
  await answers.evaluate((element) => element.setAttribute('data-probe', 'kept'))
  // Hyperliquid's ledger names a bridge deposit by the Arbitrum transaction hash, here the one the chain mined.
  hyperliquid.account.userNonFundingLedgerUpdates = [
    { time: RECORDED_AT + 30_000, hash: spedUp, delta: { type: 'deposit', usdc: '10.0' } },
  ]
  await page.clock.fastForward(5_000)
  await expect(slip.getByRole('status')).toHaveText(/^Credited 10 USDC[\d:]{8}$/)
  await expect(answers).toHaveAttribute('data-probe', 'kept')
  expect(chains.unanswered()).toEqual([])
})

test('a second tab does not overwrite an outcome the first tab stored', async ({ page, context, wallet: _wallet }) => {
  const confirming = stored({ hash: SENT, seen: false })
  await seedDeposits(page, [confirming])
  const { chains } = await openDeposit(page)
  await page.keyboard.press('Escape')

  const other = await context.newPage()
  await other.clock.install({ time: RECORDED_AT })
  await seedDeposits(other, [confirming])
  await fakeHyperliquid(other, 'testnet')
  const otherChains = await fakeChains(other, 'testnet')
  otherChains.fund(ARBITRUM_SEPOLIA, ACCOUNTS.alice, { native: 10n ** 16n, tokens: { [BRIDGE_USDC]: 50_000_000n } })
  await openMarket(other, '/hyperliquid/BTC?interval=1m')
  await expect(panel(other, 'Account').getByRole('button', { name: 'Depositing 10 USDC confirming' })).toBeVisible()

  // The tabs ask their own fake chains, so they can disagree: the first sees a revert, the second a success.
  chains.mine(SENT, 'reverted')
  await expect(panel(page, 'Account').getByRole('button', { name: 'Deposit of 10 USDC reverted' })).toBeVisible()
  await expect(panel(other, 'Account').getByRole('button', { name: 'Deposit of 10 USDC reverted' })).toBeVisible()
  const receipt = other.waitForResponse(
    async (response) =>
      (response.request().postDataJSON() as { method?: string } | null)?.method === 'eth_getTransactionReceipt'
      && ((await response.json()) as { result: unknown }).result !== null,
  )
  otherChains.mine(SENT, 'success')
  await receipt
  await other.clock.runFor(1_000)

  const records = await other.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '[]') as unknown,
    `tape:trade:v1:hyperliquid:testnet:${ACCOUNTS.alice.toLowerCase()}:deposits`,
  )
  expect(records).toEqual([expect.objectContaining({ hash: SENT, gasPaid: null, outcome: { stage: 'reverted' } })])
  await expect(panel(other, 'Account').getByRole('button', { name: 'Deposit of 10 USDC reverted' })).toBeVisible()
  expect(chains.unanswered()).toEqual([])
  expect(otherChains.unanswered()).toEqual([])
})

test('a deposit slip keeps its text readable while it washes on the credit', async ({ page, wallet }) => {
  wallet.holdSends()
  const { dialog, chains, hyperliquid, amount } = await openDeposit(page)
  await amount.fill('10')
  await dialog.getByRole('button', { name: 'Deposit 10 USDC from Arbitrum Sepolia' }).click()
  await expect(dialog.getByRole('button', { name: 'Waiting for Test Wallet…' })).toBeDisabled()
  chains.mine(SENT)
  wallet.answerSend(SENT)
  const answers = dialog.getByRole('region', { name: 'Deposit slip' }).getByRole('list', { name: 'Answers' })
  await expect(answers.getByRole('listitem')).toHaveCount(3)

  const washing = washedText(page, 'section[aria-label="Deposit slip"]')
  // Hyperliquid's ledger names a bridge deposit by the Arbitrum transaction hash.
  hyperliquid.account.userNonFundingLedgerUpdates = [
    { time: RECORDED_AT + 30_000, hash: SENT, delta: { type: 'deposit', usdc: '10.0' } },
  ]
  await page.clock.fastForward(5_000)
  const texts = await washing
  expect(texts.length).toBeGreaterThan(0)
  expect(texts.map(({ text }) => text)).toContain('From')
  // WCAG 2.2 1.4.3: 4.5:1 for text under 24px.
  expect(texts.filter(({ ratio }) => ratio < 4.5)).toEqual([])
})
