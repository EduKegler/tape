import type { Page } from '@playwright/test'
import type { Network } from '@tape/core/ids'
import { washedText } from './contrast'
import { connectWallet, expect, expectAccessible, openMarket, panel, settled, test } from './fixtures'
import { ACCEPTED, fakeHyperliquid } from './hyperliquid'
import { LIVE_REGION } from './live'
import type { ExchangeBody } from './hyperliquid'
import { RECORDED_AT } from './replay/clock'
import { ACCOUNTS } from './wallet'
import { INSIDE, ZOOMED_IN, crossedEdges } from './reflow'

const DIALOG = 'Withdraw USDC from Hyperliquid perps'
/** Hyperliquid's bridge pays out on Arbitrum, named as wagmi's chain list names it. */
const ARRIVAL: Record<Network, string> = { mainnet: 'Arbitrum One', testnet: 'Arbitrum Sepolia' }
/** The `hyperliquidChain` a user-signed action carries, from Hyperliquid's signing docs. */
const HL_CHAIN: Record<Network, string> = { mainnet: 'Mainnet', testnet: 'Testnet' }
const EXPLORER: Record<Network, string> = {
  mainnet: 'https://app.hyperliquid.xyz/explorer',
  testnet: 'https://app.hyperliquid-testnet.xyz/explorer',
}

/** An account that holds 50 USDC and nothing else, in the shape of Hyperliquid's clearinghouseState docs. */
async function openAccount(page: Page, network: Network) {
  const hyperliquid = await fakeHyperliquid(page, network)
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
  return hyperliquid
}

async function openWithdraw(page: Page, network: Network) {
  const hyperliquid = await openAccount(page, network)
  await panel(page, 'Account').getByRole('button', { name: 'Withdraw', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: DIALOG })
  return { hyperliquid, dialog, amount: dialog.getByRole('textbox', { name: 'Amount (USDC)' }) }
}

const withdrawals = (sent: readonly ExchangeBody[]) => sent.filter((body) => body.action.type === 'withdraw3')

/** Tape follows a withdrawal for a day after it sends it, the same as a deposit. */
const FOLLOW_FOR_MS = 24 * 60 * 60_000
const PAST_THE_FOLLOW = RECORDED_AT - FOLLOW_FOR_MS - 60_000

/** Stores this withdrawal before the first load only, so a reload finds what the app wrote since. */
const seedWithdrawal = (page: Page, network: Network, record: object) =>
  page.addInitScript(
    ([key, value]) => {
      if (localStorage.getItem(key!) === null) localStorage.setItem(key!, value!)
    },
    [`tape:trade:v1:hyperliquid:${network}:${ACCOUNTS.alice.toLowerCase()}:withdrawal`, JSON.stringify(record)],
  )

/** Every look Tape takes at Hyperliquid's ledger for a finalized withdrawal. */
function ledgerReads(page: Page) {
  const reads: unknown[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/info') && request.postData()?.includes('"userNonFundingLedgerUpdates"'))
      reads.push(request.postDataJSON())
  })
  return reads
}

test(
  'the withdraw form stops an amount the fee eats or the account lacks',
  { tag: '@each-network' },
  async ({ page, network, wallet }) => {
    const { hyperliquid, dialog, amount } = await openWithdraw(page, network)
    await amount.fill('1')
    await expect(dialog.getByRole('alert')).toHaveText('The fee is 1 USDC. Withdraw more than that.')
    await expectAccessible(page)
    await expect(dialog.getByRole('button', { name: `Withdraw 1 USDC to ${ARRIVAL[network]}` })).toBeDisabled()

    await amount.fill('60')
    await expect(dialog.getByRole('alert')).toHaveText('Hyperliquid perps has 50 USDC free to withdraw.')
    await expect(dialog.getByRole('button', { name: `Withdraw 60 USDC to ${ARRIVAL[network]}` })).toBeDisabled()

    await dialog.getByRole('button', { name: 'Max 50' }).click()
    await expect(amount).toHaveValue('50')
    await expect(dialog.getByRole('region', { name: 'Withdrawal slip' }).getByRole('definition')).toHaveText([
      'Hyperliquid perps',
      'Hyperliquid bridge',
      `0xf39f…2266 on ${ARRIVAL[network]}`,
      '50',
      '−1',
      '49 USDC',
      '50',
      '0',
      'About 5 min',
    ])
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: `Withdraw 50 USDC to ${ARRIVAL[network]}` })).toBeEnabled()
    expect(wallet.askedFor('sign')).toEqual([])
    expect(withdrawals(hyperliquid.sent)).toEqual([])
  },
)

test(
  'a withdrawal the wallet signs is followed until Hyperliquid sends it',
  { tag: '@each-network' },
  async ({ page, network, wallet }) => {
    const { hyperliquid, dialog, amount } = await openWithdraw(page, network)
    hyperliquid.account.userNonFundingLedgerUpdates = []
    await amount.fill('10')
    await dialog.getByRole('button', { name: `Withdraw 10 USDC to ${ARRIVAL[network]}` }).click()

    const slip = dialog.getByRole('region', { name: 'Withdrawal slip' })
    const answers = slip.getByRole('list', { name: 'Answers' }).getByRole('listitem')
    await expect(answers).toHaveText([
      /^Taken by Hyperliquid perps[\d:]{8}$/,
      new RegExp(`^Arrives in[45]:\\d\\dThe bridge signs it, then it pays out on ${ARRIVAL[network]}\\.$`),
    ])
    await expect(slip.locator(LIVE_REGION).filter({ hasText: /^Arrives in/ })).toHaveText('Arrives in')
    const [sent] = withdrawals(hyperliquid.sent) as [ExchangeBody]
    expect(sent.action).toEqual({
      type: 'withdraw3',
      signatureChainId: '0x1',
      hyperliquidChain: HL_CHAIN[network],
      destination: ACCOUNTS.alice.toLowerCase(),
      amount: '10',
      time: sent.nonce,
    })
    expect(wallet.askedFor('sign').map((asked) => asked.typedData.primaryType)).toEqual([
      'HyperliquidTransaction:Withdraw',
    ])

    await dialog.getByRole('button', { name: 'Close', exact: true }).last().click()
    const trail = panel(page, 'Account').getByRole('button', { name: /^Withdrawing 10 USDC [45]:\d\d$/ })
    await expect(trail).toBeVisible()
    await trail.click()
    await expect(answers.first()).toHaveText(/^Taken by Hyperliquid perps/)
    await slip.evaluate((element) => element.setAttribute('data-probe', 'kept'))

    // Hyperliquid's ledger names a finalized withdrawal by its nonce in thousandths, with what it sent after the fee.
    hyperliquid.account.userNonFundingLedgerUpdates = [
      {
        time: sent.nonce + 240_000,
        hash: '0x43968ea34cebe624c1ec093f57a8743182afc51d87367e518a9393e68b9e3244',
        delta: { type: 'withdraw', usdc: '9.0', nonce: sent.nonce * 1000, fee: '1.0' },
      },
    ]
    await page.clock.fastForward(15_000)
    await expect(answers).toHaveText([
      /^Taken by Hyperliquid perps[\d:]{8}$/,
      new RegExp(`^Sent 9 USDC on ${ARRIVAL[network]}[\\d:]{8}$`),
      'Hyperliquid explorer (opens in a new tab)',
    ])
    await expect(slip).toHaveAttribute('data-probe', 'kept')
    await expect(slip.getByRole('link', { name: 'Hyperliquid explorer' })).toHaveAttribute(
      'href',
      `${EXPLORER[network]}/address/${ACCOUNTS.alice.toLowerCase()}`,
    )
    await expectAccessible(page)
  },
)

test(
  'a withdrawal Hyperliquid refuses says the USDC stayed, with the venue words',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, dialog, amount } = await openWithdraw(page, network)
    // Hyperliquid testnet's answer to a withdraw3 on 2026-11-02, while its bridge paid out nothing.
    hyperliquid.exchange = () => ({ json: { status: 'err', response: 'Error withdrawing from bridge' } })
    await amount.fill('10')
    await dialog.getByRole('button', { name: `Withdraw 10 USDC to ${ARRIVAL[network]}` }).click()

    await expect(dialog.getByRole('alert')).toHaveText(
      'Hyperliquid perps refused it. The USDC stayed in the account.“Error withdrawing from bridge”',
    )
    await expect(dialog.getByRole('button', { name: `Withdraw 10 USDC to ${ARRIVAL[network]}` })).toBeEnabled()
    await expectAccessible(page)
  },
)

test(
  'a withdrawal declined in the wallet sends nothing and keeps the form',
  { tag: '@each-network' },
  async ({ page, network, wallet }) => {
    const { hyperliquid, dialog, amount } = await openWithdraw(page, network)
    await amount.fill('10')
    wallet.rejectNextSign()
    await dialog.getByRole('button', { name: `Withdraw 10 USDC to ${ARRIVAL[network]}` }).click()
    await expect(dialog.getByRole('alert')).toHaveText('Declined in the walletNothing was sent.')
    await expect(dialog.getByRole('button', { name: `Withdraw 10 USDC to ${ARRIVAL[network]}` })).toBeEnabled()
    await expectAccessible(page)
    expect(wallet.askedFor('sign')).toEqual([])
    expect(withdrawals(hyperliquid.sent)).toEqual([])
  },
)

test(
  'a withdrawal with no answer sends again only when the trader asks',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, dialog, amount } = await openWithdraw(page, network)
    hyperliquid.exchange = () => ({ abort: 'timedout' })
    await amount.fill('10')
    await dialog.getByRole('button', { name: `Withdraw 10 USDC to ${ARRIVAL[network]}` }).click()

    await expect(dialog.getByRole('alert')).toHaveText(
      'No answer came back. It may have gone through.Open the Hyperliquid explorer (opens in a new tab) before you withdraw again.',
    )
    await expect.poll(() => withdrawals(hyperliquid.sent).length).toBe(1)
    await amount.fill('12')
    await expect(dialog.getByRole('alert')).toHaveCount(1)

    hyperliquid.exchange = () => ACCEPTED
    await dialog.getByRole('button', { name: `Withdraw again 12 USDC to ${ARRIVAL[network]}` }).click()
    await expect(dialog.getByRole('region', { name: 'Withdrawal slip' })).toHaveAttribute(
      'data-withdraw-stage',
      'pending',
    )
    expect(withdrawals(hyperliquid.sent).map((body) => body.action.amount)).toEqual(['10', '12'])
  },
)

test(
  'a sent withdrawal keeps its slip through a reload and a trip to another venue',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, dialog, amount } = await openWithdraw(page, network)
    hyperliquid.account.userNonFundingLedgerUpdates = []
    await amount.fill('10')
    await dialog.getByRole('button', { name: `Withdraw 10 USDC to ${ARRIVAL[network]}` }).click()
    const slip = dialog.getByRole('region', { name: 'Withdrawal slip' })
    await expect(slip).toHaveAttribute('data-withdraw-stage', 'pending')
    await dialog.getByRole('button', { name: 'Close', exact: true }).last().click()

    const trail = panel(page, 'Account').getByRole('button', { name: /^Withdrawing 10 USDC [45]:\d\d$/ })
    await page.reload()
    await expect(trail).toBeVisible()

    const venues = page.getByRole('navigation', { name: 'Venue' })
    await venues.getByRole('link', { name: 'Binance' }).click()
    await expect(panel(page, 'Account').getByText('Binance is read only in Tape.')).toBeVisible()
    await venues.getByRole('link', { name: 'Hyperliquid' }).click()
    await expect(trail).toBeVisible()

    await trail.click()
    await expect(slip.getByRole('definition')).toHaveText([
      'Hyperliquid perps',
      'Hyperliquid bridge',
      `0xf39f…2266 on ${ARRIVAL[network]}`,
      '10',
      '−1',
      '9 USDC',
      '50',
      '40',
      'About 5 min',
    ])
    expect(withdrawals(hyperliquid.sent)).toHaveLength(1)
  },
)

test(
  'a withdrawal of everything keeps its slip after the account reads empty',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, dialog } = await openWithdraw(page, network)
    hyperliquid.account.userNonFundingLedgerUpdates = []
    await dialog.getByRole('button', { name: 'Max 50' }).click()
    await dialog.getByRole('button', { name: `Withdraw 50 USDC to ${ARRIVAL[network]}` }).click()
    await expect(dialog.getByRole('region', { name: 'Withdrawal slip' })).toHaveAttribute(
      'data-withdraw-stage',
      'pending',
    )
    await dialog.getByRole('button', { name: 'Close', exact: true }).last().click()
    const [sent] = withdrawals(hyperliquid.sent) as [ExchangeBody]

    const emptied = { accountValue: '0.0', totalNtlPos: '0.0', totalRawUsd: '0.0', totalMarginUsed: '0.0' }
    hyperliquid.account.clearinghouseState = {
      marginSummary: emptied,
      crossMarginSummary: emptied,
      crossMaintenanceMarginUsed: '0.0',
      withdrawable: '0.0',
      assetPositions: [],
      time: 0,
    }
    await page.clock.fastForward(10_000)
    const account = panel(page, 'Account')
    await expect(account.getByText('No account on this venue yet. Deposit to start.')).toBeVisible()
    await expect(account.getByRole('button', { name: /^Withdrawing 50 USDC [45]:\d\d$/ })).toBeVisible()

    hyperliquid.account.userNonFundingLedgerUpdates = [
      {
        time: sent.nonce + 240_000,
        hash: '0x43968ea34cebe624c1ec093f57a8743182afc51d87367e518a9393e68b9e3244',
        delta: { type: 'withdraw', usdc: '49.0', nonce: sent.nonce * 1000, fee: '1.0' },
      },
    ]
    await page.clock.fastForward(15_000)
    const finished = account.getByRole('button', { name: 'Sent 49 USDC' })
    await finished.click()
    await dialog.getByRole('button', { name: 'Close', exact: true }).last().click()
    await expect(dialog).toBeHidden()
    await expect(finished).toHaveCount(0)
  },
)

test(
  'the withdraw dialog starts on the amount, and Escape gives the focus back to what opened it',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, dialog, amount } = await openWithdraw(page, network)
    hyperliquid.account.userNonFundingLedgerUpdates = []
    const account = panel(page, 'Account')
    await expect(amount).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(account.getByRole('button', { name: 'Withdraw', exact: true })).toBeFocused()

    await account.getByRole('button', { name: 'Withdraw', exact: true }).click()
    await amount.fill('10')
    await dialog.getByRole('button', { name: `Withdraw 10 USDC to ${ARRIVAL[network]}` }).click()
    await expect(dialog.getByRole('region', { name: 'Withdrawal slip' })).toHaveAttribute(
      'data-withdraw-stage',
      'pending',
    )
    await dialog.getByRole('button', { name: 'Close', exact: true }).last().click()
    const trail = account.getByRole('button', { name: /^Withdrawing 10 USDC [45]:\d\d$/ })
    await trail.click()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(trail).toBeFocused()
  },
)

test(
  'while the wallet signs, Escape and a click outside keep the withdraw dialog open',
  { tag: '@each-network' },
  async ({ page, network, wallet }) => {
    const { dialog, amount } = await openWithdraw(page, network)
    await amount.fill('10')
    const release = wallet.holdSign(1)
    await expect(dialog.getByRole('status')).toHaveCount(1)
    await expect(dialog.getByRole('status')).toBeEmpty()
    await dialog.getByRole('button', { name: `Withdraw 10 USDC to ${ARRIVAL[network]}` }).click()
    await expect(dialog.getByRole('status')).toHaveText('Confirm in your wallet. Esc stays here until you answer it.')
    await page.keyboard.press('Escape')
    await page.mouse.click(4, 4)
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Waiting for your wallet…' })).toBeDisabled()
    await expectAccessible(page)

    release()
    await expect(dialog.getByRole('region', { name: 'Withdrawal slip' })).toHaveAttribute(
      'data-withdraw-stage',
      'pending',
    )
  },
)

test(
  'a withdrawal sent a day ago tells the trader to check it, and Tape does not look for it',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    await seedWithdrawal(page, network, {
      amount: '10000000',
      nonce: PAST_THE_FOLLOW,
      sentAt: PAST_THE_FOLLOW,
      before: '50000000',
    })
    const reads = ledgerReads(page)
    const hyperliquid = await openAccount(page, network)
    hyperliquid.account.userNonFundingLedgerUpdates = []

    const account = panel(page, 'Account')
    const trail = account.getByRole('button', { name: 'Withdrawal of 10 USDC check' })
    await trail.click()
    const dialog = page.getByRole('dialog', { name: DIALOG })
    const slip = dialog.getByRole('region', { name: 'Withdrawal slip' })
    await expect(slip.getByRole('list', { name: 'Answers' }).getByRole('listitem')).toHaveText([
      /^Taken by Hyperliquid perps[\d:]{8}$/,
      'Check manually. Tape stopped following it after 24 h.Open the Hyperliquid explorer (opens in a new tab) to see where it is.',
    ])
    await expect(slip.getByRole('link', { name: 'Hyperliquid explorer' })).toHaveAttribute(
      'href',
      `${EXPLORER[network]}/address/${ACCOUNTS.alice.toLowerCase()}`,
    )
    await settled(page)
    await expectAccessible(page)
    const fresh = dialog.getByRole('button', { name: 'New withdrawal' })
    await expect(fresh).toBeVisible()
    await page.clock.fastForward(30_000)
    expect(reads).toEqual([])

    await fresh.click()
    await expect(dialog.getByRole('textbox', { name: 'Amount (USDC)' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(trail).toHaveCount(0)
  },
)

test(
  'a withdrawal Hyperliquid sent keeps its receipt past the day Tape follows it',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    await seedWithdrawal(page, network, {
      amount: '10000000',
      nonce: PAST_THE_FOLLOW,
      sentAt: PAST_THE_FOLLOW,
      before: '50000000',
      outcome: { stage: 'finalized', received: '9000000', at: PAST_THE_FOLLOW + 240_000 },
    })
    const reads = ledgerReads(page)
    const hyperliquid = await openAccount(page, network)
    hyperliquid.account.userNonFundingLedgerUpdates = []

    await panel(page, 'Account').getByRole('button', { name: 'Sent 9 USDC' }).click()
    const slip = page.getByRole('dialog', { name: DIALOG }).getByRole('region', { name: 'Withdrawal slip' })
    await expect(slip.getByRole('list', { name: 'Answers' }).getByRole('listitem')).toHaveText([
      /^Taken by Hyperliquid perps[\d:]{8}$/,
      new RegExp(`^Sent 9 USDC on ${ARRIVAL[network]}[\\d:]{8}$`),
      'Hyperliquid explorer (opens in a new tab)',
    ])
    expect(reads).toEqual([])
  },
)

test(
  'Tape stops looking for a withdrawal when its day runs out, and says to check it',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const sentAt = RECORDED_AT - FOLLOW_FOR_MS + 30_000
    await seedWithdrawal(page, network, { amount: '10000000', nonce: sentAt, sentAt, before: '50000000' })
    const reads = ledgerReads(page)
    const hyperliquid = await openAccount(page, network)
    hyperliquid.account.userNonFundingLedgerUpdates = []

    const account = panel(page, 'Account')
    await expect(account.getByRole('button', { name: /^Withdrawing 10 USDC due$/ })).toBeVisible()
    await expect.poll(() => reads.length).toBeGreaterThan(0)
    await page.clock.fastForward(45_000)
    await expect(account.getByRole('button', { name: 'Withdrawal of 10 USDC check' })).toBeVisible()
    const looked = reads.length
    await page.clock.fastForward(60_000)
    await expect(account.getByRole('button', { name: 'Withdrawal of 10 USDC check' })).toBeVisible()
    expect(reads).toHaveLength(looked)
  },
)

test(
  'a withdrawal slip keeps its text readable while it washes on the payout',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const { hyperliquid, dialog, amount } = await openWithdraw(page, network)
    hyperliquid.account.userNonFundingLedgerUpdates = []
    await amount.fill('10')
    await dialog.getByRole('button', { name: `Withdraw 10 USDC to ${ARRIVAL[network]}` }).click()
    const answers = dialog.getByRole('region', { name: 'Withdrawal slip' }).getByRole('list', { name: 'Answers' })
    await expect(answers.getByRole('listitem').first()).toHaveText(/^Taken by Hyperliquid perps/)
    const [sent] = withdrawals(hyperliquid.sent) as [ExchangeBody]

    const washing = washedText(page, 'section[aria-label="Withdrawal slip"]')
    // Hyperliquid's ledger names a finalized withdrawal by its nonce in thousandths, with what it sent after the fee.
    hyperliquid.account.userNonFundingLedgerUpdates = [
      {
        time: sent.nonce + 240_000,
        hash: '0x43968ea34cebe624c1ec093f57a8743182afc51d87367e518a9393e68b9e3244',
        delta: { type: 'withdraw', usdc: '9.0', nonce: sent.nonce * 1000, fee: '1.0' },
      },
    ]
    await page.clock.fastForward(15_000)
    const texts = await washing
    expect(texts.length).toBeGreaterThan(0)
    expect(texts.map(({ text }) => text)).toContain('From')
    // WCAG 2.2 1.4.3: 4.5:1 for text under 24px.
    expect(texts.filter(({ ratio }) => ratio < 4.5)).toEqual([])
  },
)

for (const size of [ZOOMED_IN, { width: 640, height: 400 }])
  test(`at ${size.width}×${size.height} the withdraw dialog fits and its amount and close are reachable`, async ({
    page,
    network,
    wallet: _wallet,
  }) => {
    const { dialog, amount } = await openWithdraw(page, network)
    await settled(page)
    await page.setViewportSize(size)
    expect(await crossedEdges(dialog)).toEqual(INSIDE)
    for (const control of [amount, dialog.getByRole('button', { name: 'Close', exact: true })]) {
      await control.scrollIntoViewIfNeeded()
      await expect(control).toBeInViewport()
    }
  })
