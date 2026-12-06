import type { Page } from '@playwright/test'
import { fakeChains } from './chain'
import {
  TEST_WALLET,
  connectPanel,
  connectWallet,
  expect,
  expectAccessible,
  openMarket,
  panel,
  settled,
  test,
} from './fixtures'
import { fakeHyperliquid } from './hyperliquid'
import { ACCOUNTS } from './wallet'

const ALICE = `${ACCOUNTS.alice.slice(0, 6)}…${ACCOUNTS.alice.slice(-4)}`

test.beforeEach(async ({ page }) => {
  await fakeHyperliquid(page, 'mainnet')
})

const EMAIL_HINT =
  "Signed in to Hyperliquid with email? Export it from Hyperliquid's settings with Export Email Wallet (opens in a new tab), import it into your wallet, then connect here."
const EXPORT_DOCS = 'https://hyperliquid.gitbook.io/hyperliquid-docs/onboarding/export-your-email-wallet'

async function connectListAndEscape(page: Page) {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const connect = page.getByRole('banner').getByRole('button', { name: 'Connect', exact: true })
  await connect.click()

  const dialog = connectPanel(page)
  await expect(dialog.getByRole('button', { name: /^(Rabby Wallet|MetaMask) Detected$/ })).toHaveCount(2)
  await expect(dialog.getByRole('button', { name: /WalletConnect/ })).toHaveCount(0)
  await expect(dialog.getByText('In this browser')).toBeVisible()
  await expect(
    dialog.getByText('Connecting shares your address. Nothing is signed until you enable trading on a venue.'),
  ).toBeVisible()
  await expect(dialog.getByText(EMAIL_HINT)).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'Export Email Wallet' })).toHaveAttribute('href', EXPORT_DOCS)
  await expect(dialog.getByRole('button', { name: /^Rabby Wallet/ })).toBeFocused()
  await settled(page)
  await expectAccessible(page)

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(connect).toBeFocused()
}

test.describe('with two browser wallets', () => {
  test.use({ walletNames: ['Rabby Wallet', 'MetaMask'] })

  test('the header Connect lists each wallet the browser announces, and Escape hands focus back', async ({
    page,
    wallet,
  }) => {
    await connectListAndEscape(page)
    expect(wallet.asked()).toEqual([])
  })
})

test('a browser with no wallet says so and points at two to install', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await page.getByRole('banner').getByRole('button', { name: 'Connect', exact: true }).click()
  const dialog = connectPanel(page)
  await expect(dialog.getByText('No wallet in this browser')).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'Rabby' })).toHaveAttribute('href', 'https://rabby.io')
  await expect(dialog.getByRole('link', { name: 'MetaMask' })).toHaveAttribute('href', 'https://metamask.io')
  await expect(dialog.getByRole('link', { name: 'Rabby (opens in a new tab)' })).toBeVisible()
  await expect(dialog.getByText(EMAIL_HINT)).toBeVisible()
  await page.mouse.click(20, 600)
  await expect(dialog).toHaveCount(0)
})

test('a refused connection says the wallet said no, and Try again connects into the header chip', async ({
  page,
  wallet,
}) => {
  await fakeChains(page, 'mainnet')
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  wallet.rejectNextConnect()
  await page.getByRole('banner').getByRole('button', { name: 'Connect', exact: true }).click()
  const dialog = connectPanel(page)
  await dialog.getByRole('button', { name: new RegExp(`^${TEST_WALLET}`) }).click()

  await expect(dialog.getByRole('alert')).toHaveText(`Connection rejected${TEST_WALLET} said no. Nothing was shared.`)
  await expect(dialog.getByRole('button', { name: 'Try again' })).toBeFocused()
  await expect(dialog.getByRole('button', { name: 'Other wallet' })).toBeVisible()
  await settled(page)
  await expectAccessible(page)
  expect(wallet.asked()).toEqual([])

  await dialog.getByRole('button', { name: 'Try again' }).click()
  await expect(dialog).toHaveCount(0)
  const chip = page.getByRole('banner').getByRole('button', { name: ALICE })
  await expect(chip).toBeFocused()
  await expect(chip).toHaveText(ALICE)
  await expect(page.getByRole('banner').getByRole('button', { name: 'Connect', exact: true })).toHaveCount(0)
  await expect(panel(page, 'Order ticket').getByText('Approve a trading key')).toBeVisible()
  expect(wallet.asked()).toEqual([{ kind: 'connect', account: 'alice' }])
})

test('the wait names the wallet and counts up, and Cancel goes back to the list', async ({ page, wallet }) => {
  await fakeChains(page, 'mainnet')
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const release = wallet.holdNextConnect()
  await page.getByRole('banner').getByRole('button', { name: 'Connect', exact: true }).click()
  const dialog = connectPanel(page)
  await dialog.getByRole('button', { name: new RegExp(`^${TEST_WALLET}`) }).click()

  await expect(dialog.getByRole('status')).toHaveText(
    `Waiting for ${TEST_WALLET}Approve the connection in the ${TEST_WALLET} popup.`,
  )
  await expect(dialog.getByRole('timer')).toHaveText(/^0:0[1-9]\.\dsince the request$/)
  await settled(page)
  await expectAccessible(page)

  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog.getByRole('button', { name: new RegExp(`^${TEST_WALLET}`) })).toBeFocused()
  release()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('banner').getByRole('button', { name: ALICE })).toBeVisible()
})

test('a reload restores the wallet without showing Connect first', async ({ page, wallet: _wallet }) => {
  await fakeChains(page, 'mainnet')
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const banner = page.getByRole('banner')
  await connectWallet(page, banner.getByRole('button', { name: 'Connect', exact: true }))

  await page.addInitScript(() => {
    const look = () => {
      const root = document.documentElement as Element | null
      const styled = root !== null && getComputedStyle(root).getPropertyValue('--option') !== ''
      const shown =
        styled
        && [...document.querySelectorAll('header button')].some(
          (button) => button.textContent === 'Connect' && button.checkVisibility({ visibilityProperty: true }),
        )
      if (shown) Reflect.set(window, 'connectShown', true)
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await page.reload()
  await expect(banner.getByRole('button', { name: ALICE })).toBeVisible()
  expect(await page.evaluate(() => Reflect.get(window, 'connectShown') === true)).toBe(false)
})

async function askBeforeDisconnect(page: Page) {
  await fakeChains(page, 'mainnet')
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const banner = page.getByRole('banner')
  await connectWallet(page, banner.getByRole('button', { name: 'Connect', exact: true }))
  const chip = banner.getByRole('button', { name: ALICE })

  await chip.click()
  const dialog = page.getByRole('dialog', { name: 'Disconnect this wallet?' })
  await expect(dialog).toContainText(`${TEST_WALLET}${ALICE}`)
  await expect(dialog.getByRole('button', { name: 'Disconnect' })).toBeFocused()
  await settled(page)
  await expectAccessible(page)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(chip).toBeFocused()

  await chip.click()
  await dialog.getByRole('button', { name: 'Stay connected' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(chip).toBeFocused()

  await chip.click()
  await dialog.getByRole('button', { name: 'Disconnect' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(banner.getByRole('button', { name: 'Connect', exact: true })).toBeFocused()
  return chip
}

test('the address chip opens a small panel that asks before it disconnects', async ({ page, wallet: _wallet }) => {
  await expect(await askBeforeDisconnect(page)).toHaveCount(0)
})

test('a wallet that will not disconnect brings the panel back and says so', async ({ page, wallet: _wallet }) => {
  await fakeChains(page, 'mainnet')
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const banner = page.getByRole('banner')
  await connectWallet(page, banner.getByRole('button', { name: 'Connect', exact: true }))
  // wagmi's injected connector swallows a failed wallet_revokePermissions; only removing its listeners can throw.
  await page.evaluate(() => {
    const provider = (window as unknown as { ethereum: { removeListener: unknown; keep?: unknown } }).ethereum
    provider.keep = provider.removeListener
    provider.removeListener = () => {
      throw new Error('The wallet would not let go')
    }
  })
  const chip = banner.getByRole('button', { name: ALICE })
  await chip.click()
  const dialog = page.getByRole('dialog', { name: 'Disconnect this wallet?' })
  await dialog.getByRole('button', { name: 'Disconnect' }).click()
  await expect(dialog.getByRole('alert')).toHaveText(
    `Tape could not disconnect ${TEST_WALLET}. Try again, or disconnect it in the wallet.`,
  )
  await settled(page)
  const opacity = () =>
    dialog.evaluate((node) => {
      let shown = 1
      for (let element: Element | null = node; element; element = element.parentElement)
        shown *= Number(getComputedStyle(element).opacity)
      return shown
    })
  await expect.poll(opacity).toBe(1)
  await expectAccessible(page)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(chip).toBeFocused()

  await page.evaluate(() => {
    const provider = (window as unknown as { ethereum: { removeListener: unknown; keep: unknown } }).ethereum
    provider.removeListener = provider.keep
  })
  await chip.click()
  await dialog.getByRole('button', { name: 'Disconnect' }).click()
  await expect(chip).toHaveCount(0)
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test.describe('with two browser wallets', () => {
    test.use({ walletNames: ['Rabby Wallet', 'MetaMask'] })

    test('the header Connect lists each wallet and Escape hands focus back', async ({ page, wallet }) => {
      await connectListAndEscape(page)
      expect(wallet.asked()).toEqual([])
      expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
    })
  })

  test('the address chip asks before it disconnects', async ({ page, wallet: _wallet }) => {
    await expect(await askBeforeDisconnect(page)).toHaveCount(0)
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
  })
})
