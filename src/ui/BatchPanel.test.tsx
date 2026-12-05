import { describe, expect, it } from 'vitest'
import type { Qty } from '@tape/core/fixed'
import { marketKey, toBase } from '@tape/core/ids'
import type { MarketSpec } from '@tape/core/market'
import { toDecimal } from '@tape/trade/types'
import type { AccountRef, Capabilities, Position } from '@tape/trade/types'
import { renderWithApp } from '#/test/render'
import { CloseAllPanel } from './BatchPanel'
import { Anchored, Button } from './primitives'

const account: AccountRef = {
  venue: 'hyperliquid',
  network: 'testnet',
  owner: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
}
const caps: Capabilities = {
  tif: ['gtc', 'ioc', 'post-only'],
  triggers: null,
  leverage: false,
  scaleOrders: 0,
  trailingStop: false,
  restingReduceOnly: true,
  wholeExits: true,
}
const spec = (base: string): MarketSpec => ({
  key: marketKey('hyperliquid', toBase(base)),
  venue: 'hyperliquid',
  base: toBase(base),
  quote: 'USDC',
  kind: 'perp',
  venueSymbol: base,
  scale: { px: 1, qty: 5 },
  tick: { kind: 'sigfig', figures: 5 },
  step: 1 as Qty,
})
const held = (symbol: string, side: Position['side'], size: string, pnl: string): Position => ({
  symbol,
  side,
  size: toDecimal(size),
  entry: toDecimal('100'),
  mark: null,
  unrealizedPnl: toDecimal(pnl),
  liquidation: null,
  leverage: null,
})

const panel = (positions: readonly Position[]) =>
  renderWithApp(
    <Anchored open onOpenChange={() => {}} trigger={<Button look="quiet">Close all</Button>}>
      <CloseAllPanel
        account={account}
        venue="Hyperliquid"
        positions={positions}
        specOf={spec}
        caps={caps}
        onDone={() => {}}
      />
    </Anchored>,
  )

describe('close all', () => {
  const mixed = [held('BTC', 'long', '0.002', '10'), held('ETH', 'short', '0.5', '-5')]

  it('offers to close every position at market when it opens', async () => {
    const screen = await panel(mixed)
    await expect.element(screen.getByRole('button', { name: 'Close 2 positions at market' })).toBeEnabled()
  })

  it('narrows to the positions in loss, then closes them at mid', async () => {
    const screen = await panel(mixed)
    await screen.getByRole('radio', { name: 'In loss 1' }).click()
    await expect.element(screen.getByRole('button', { name: 'Close 1 position at market' })).toBeEnabled()
    await screen.getByRole('radio', { name: 'At mid' }).click()
    await expect.element(screen.getByRole('button', { name: 'Close 1 position at mid' })).toBeEnabled()
  })

  it('cannot send when the chosen scope holds no position', async () => {
    const screen = await panel([held('BTC', 'long', '0.002', '10'), held('ETH', 'short', '0.5', '5')])
    await screen.getByRole('radio', { name: 'In loss 0' }).click()
    await expect.element(screen.getByRole('button', { name: 'Close 0 positions at market' })).toBeDisabled()
  })
})
