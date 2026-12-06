import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { fakeChains } from './chain'
import { connectWallet, expect, expectAccessible, openMarket, panel, settled, test } from './fixtures'
import { fakeHyperliquid } from './hyperliquid'
import { RECORDED_AT } from './replay/clock'
import { ACCOUNTS } from './wallet'
import { INSIDE, ZOOMED_IN, crossedEdges } from './reflow'

/** Circle's USDC on Base, from Circle's contract addresses page. */
const BASE = 8453
const BASE_USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'

/** The deposit form on the Base CCTP route. Nothing here sends: a mainnet build only reads the form. */
async function openCctpDeposit(page: Page) {
  const hyperliquid = await fakeHyperliquid(page, 'mainnet')
  const chains = await fakeChains(page, 'mainnet')
  chains.fund(BASE, ACCOUNTS.alice, { native: 10n ** 16n, tokens: { [BASE_USDC]: 800_000_000n } })
  // The shape of Circle's burn fee reply in its CCTP v2 docs: 1 bps for a Fast Transfer, and the HyperCore forward in USDC units.
  await page.route('https://iris-api.circle.com/v2/burn/USDC/fees/**', (route) =>
    route.fulfill({
      json: [
        { finalityThreshold: 1000, minimumFee: 1, forwardFee: { low: 150_000, med: 200_000, high: 250_000 } },
        { finalityThreshold: 2000, minimumFee: 0, forwardFee: { low: 150_000, med: 200_000, high: 250_000 } },
      ],
      headers: { 'access-control-allow-origin': '*' },
    }),
  )
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await connectWallet(page, page.getByRole('banner').getByRole('button', { name: 'Connect', exact: true }))
  await panel(page, 'Account').getByRole('button', { name: 'Deposit', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Deposit USDC to Hyperliquid perps' })
  await settled(page)
  await dialog.getByRole('combobox', { name: 'From' }).selectOption({ label: 'Base · 800 USDC' })
  return { dialog, chains, hyperliquid, amount: dialog.getByRole('textbox', { name: 'Amount' }) }
}

test('a CCTP deposit reads the fee Circle expects and its ceiling, never the ceiling as the fee', async ({
  page,
  wallet,
}) => {
  const { dialog, chains, hyperliquid, amount } = await openCctpDeposit(page)
  await amount.fill('500')

  // 1 bps of 500 is 0.05, plus the 0.2 forward. The ceiling pads the 0.05 by a fifth and takes the 0.25 forward.
  await expect(dialog.locator('dt:text-is("Fee") + dd')).toHaveText('About 0.25 USDC, at most 0.31')
  await expect(dialog.locator('dt:text-is("You receive") + dd')).toHaveText('About 499.75 USDC, at least 499.69')
  await expect(dialog.locator('dt:text-is("Wallet asks") + dd')).toHaveText(
    'Twice: approve exactly 500 USDC, then deposit',
  )
  await expectAccessible(page)
  expect(wallet.askedFor('send')).toEqual([])
  expect(hyperliquid.sent).toEqual([])
  expect(chains.unanswered()).toEqual([])
})

test('a CCTP deposit whose fee is a large share says so without blocking', async ({ page, wallet }) => {
  const { dialog, chains, amount } = await openCctpDeposit(page)
  await amount.fill('1')

  // 1 bps of 1 USDC is 100 units, plus the 200,000 unit forward: 200,100 of 1,000,000 units is 20.01%.
  await expect(dialog.locator('[data-deposit-issue="high-fee"]').getByRole('status')).toHaveText(
    'The fee should be about 20.01% of this deposit.',
  )
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Deposit 1 USDC from Base' })).toBeEnabled()
  await expectAccessible(page)
  expect(wallet.askedFor('send')).toEqual([])
  expect(chains.unanswered()).toEqual([])
})

test('a CCTP deposit the fee can swallow is stopped', async ({ page, wallet }) => {
  const { dialog, chains, amount } = await openCctpDeposit(page)
  await amount.fill('0.25')

  // 1 bps of 250,000 units is 25, padded by a fifth to 30, plus the 250,000 unit high forward: 250,030 units.
  await expect(dialog.locator('[data-deposit-issue="fee-exceeds-amount"]').getByRole('alert')).toHaveText(
    'The fee can reach 0.25003 USDC, which leaves nothing to credit.',
  )
  await expect(dialog.getByRole('button', { name: 'Deposit 0.25 USDC from Base' })).toBeDisabled()
  expect(wallet.askedFor('send')).toEqual([])
  expect(chains.unanswered()).toEqual([])
})

test('a CCTP deposit Circle has not forwarded after half an hour says to check manually', async ({ page, wallet }) => {
  const hash = `0x${'ab'.repeat(32)}`
  const sentHalfAnHourAgo = {
    chainId: BASE,
    amount: '10000000',
    fee: { expected: '200100', max: '250120' },
    hash,
    sentAt: RECORDED_AT - 31 * 60_000,
    gasPaid: '1',
    outcome: null,
  }
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key!, value!),
    [`tape:trade:v1:hyperliquid:mainnet:${ACCOUNTS.alice.toLowerCase()}:deposits`, JSON.stringify([sentHalfAnHourAgo])],
  )
  // Circle's recorded reply for a burn it has not attested yet. Base is CCTP domain 6.
  const unattested = (
    JSON.parse(
      readFileSync(new URL('../packages/trade/src/__fixtures__/cctp.hypercore.json', import.meta.url), 'utf8'),
    ) as { iris: { unattested: { body: unknown } } }
  ).iris.unattested.body
  await page.route(
    (url) => url.href === `https://iris-api.circle.com/v2/messages/6?transactionHash=${hash}`,
    (route) => route.fulfill({ json: unattested, headers: { 'access-control-allow-origin': '*' } }),
  )
  const { dialog, chains } = await openCctpDeposit(page)
  const row = dialog.getByRole('region', { name: 'Recent deposits' }).getByRole('button')
  await expect(row).toHaveText(/^10 USDC · Base · [\d:]{8}Check manually$/)
  await row.click()

  const slip = dialog.getByRole('region', { name: 'Deposit slip' })
  await expect(slip.getByRole('alert')).toHaveText(
    `Check manually. Circle has not completed the forward after 30 minOpen the Circle message (opens in a new tab), or give support the source transaction hash:${hash}`,
  )
  await expect(slip.getByRole('link', { name: 'Circle message' })).toHaveAttribute(
    'href',
    `https://iris-api.circle.com/v2/messages/6?transactionHash=${hash}`,
  )
  await expectAccessible(page)
  expect(wallet.askedFor('send')).toEqual([])
  expect(chains.unanswered()).toEqual([])
})

for (const size of [ZOOMED_IN, { width: 640, height: 400 }])
  test(`at ${size.width}×${size.height} the deposit dialog fits and its amount and close are reachable`, async ({
    page,
    wallet: _wallet,
  }) => {
    const { dialog, amount } = await openCctpDeposit(page)
    await page.setViewportSize(size)
    expect(await crossedEdges(dialog)).toEqual(INSIDE)
    for (const control of [amount, dialog.getByRole('button', { name: 'Close', exact: true })]) {
      await control.scrollIntoViewIfNeeded()
      await expect(control).toBeInViewport()
    }
  })
