import { describe, expect, it } from 'vitest'
import { marketKey, toBase } from '@tape/core/ids'
import { topicKey } from '#/core/topics'
import type { FrameStatus, TradeRow, TradesFrame } from '#/core/topics'
import { hubWith, renderWithApp } from '#/test/render'
import { Trades } from './Trades'

const market = marketKey('hyperliquid', toBase('BTC'))
const frame = (status: FrameStatus, rows: readonly TradeRow[]): TradesFrame => ({
  kind: 'trades',
  key: topicKey({ kind: 'trades', market }),
  version: 1,
  status,
  liveAt: status === 'live' ? Date.now() : null,
  rows,
  last: rows[0]?.px ?? '',
  lastSide: rows[0]?.side ?? null,
})
const trades = (sent: TradesFrame) =>
  renderWithApp(<Trades market={market} source="Hyperliquid" />, { hub: hubWith([sent]) })

describe('trades', () => {
  it('says no trade has printed once the feed is live and empty', async () => {
    const screen = await trades(frame('live', []))
    await expect.element(screen.getByText('No trades yet.')).toBeVisible()
  })

  it('says nothing about trades before the feed is live', async () => {
    const screen = await renderWithApp(<Trades market={market} source="Hyperliquid" />, { hub: hubWith([]) })
    await expect.element(screen.getByRole('heading', { name: 'Trades' })).toBeVisible()
    await expect.element(screen.getByText('No trades yet.')).not.toBeInTheDocument()
  })

  it('lists a trade instead once one prints', async () => {
    const screen = await trades(frame('live', [{ id: '1', px: '80000', qty: '0.01', side: 'buy', time: Date.now() }]))
    await expect.element(screen.getByRole('button', { name: /^Buy 80000/ })).toBeVisible()
    await expect.element(screen.getByText('No trades yet.')).not.toBeInTheDocument()
  })
})
