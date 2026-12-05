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
  await expect(network.locator('option:checked')).toHaveText('Other network')
  await expect(network.getByRole('option')).toHaveText(['Other network', 'Arbitrum Sepolia', 'Sepolia'])
  await expectAccessible(page)
  await network.selectOption({ label: 'Arbitrum Sepolia' })
  await expect(network).toHaveValue('421614')
  await expect(network.getByRole('option', { name: 'Other network' })).toHaveCount(0)
  expect(wallet.askedFor('add-chain')).toEqual([{ kind: 'add-chain', from: 1, to: 421614 }])
})
