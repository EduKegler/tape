import { fakeChains } from './chain'
import { connectWallet, expect, expectAccessible, openMarket, test } from './fixtures'
import { fakeHyperliquid } from './hyperliquid'

test('a wallet on a network the build does not list shows Other network, and picking one switches', async ({
  page,
  wallet,
}) => {
  await fakeHyperliquid(page, 'testnet')
  await fakeChains(page, 'testnet')
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const banner = page.getByRole('banner')
  await connectWallet(page, banner.getByRole('button', { name: 'Connect', exact: true }))
  const network = banner.getByRole('combobox', { name: 'Network' })
  await expect(network.getByText('Other network', { exact: true }).first()).toBeVisible()
  await expectAccessible(page)
  const list = page.getByRole('listbox')
  await network.press('Enter')
  await expect(list.getByRole('option')).toHaveText(['Arbitrum Sepolia', 'Sepolia'])
  await expect(list.getByRole('option', { selected: true })).toHaveCount(0)
  await list.getByRole('option', { name: 'Arbitrum Sepolia' }).press('Enter')
  await expect.poll(() => wallet.askedFor('add-chain')).toEqual([{ kind: 'add-chain', from: 1, to: 421614 }])
  await network.press('Enter')
  await expect(list.getByRole('option', { selected: true })).toHaveText('Arbitrum Sepolia')
})

test('picking a network with the mouse asks the wallet once', async ({ page, wallet }) => {
  await fakeHyperliquid(page, 'testnet')
  await fakeChains(page, 'testnet')
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const banner = page.getByRole('banner')
  await connectWallet(page, banner.getByRole('button', { name: 'Connect', exact: true }))
  await banner.getByRole('combobox', { name: 'Network' }).click()
  await page.getByRole('option', { name: 'Sepolia', exact: true }).click()
  await expect.poll(() => wallet.askedFor('switch-chain')).toEqual([{ kind: 'switch-chain', from: 1, to: 11155111 }])
  expect(wallet.askedFor('add-chain')).toEqual([])
})
