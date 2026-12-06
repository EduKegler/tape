import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { marketKey, toBase } from '@tape/core/ids'
import { topicKey } from '#/core/topics'
import type { FrameStatus, TradeRow, TradesFrame } from '#/core/topics'
import { feedableHub, hubWith, renderWithApp } from '#/test/render'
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

  it('keeps keyboard focus on the same place in the list when new trades push the focused row out', async () => {
    const printed = (from: number, count: number): TradeRow[] =>
      Array.from({ length: count }, (_, index) => ({
        id: `t${from + index}`,
        px: String(80_000 + from + index),
        qty: '0.01',
        side: 'buy',
        time: Date.now() - index,
      }))
    const { hub, send } = feedableHub([frame('live', printed(0, 3))])
    const screen = await renderWithApp(<Trades market={market} source="Hyperliquid" />, { hub })
    await expect.element(screen.getByRole('button', { name: /^Buy 80002/ })).toBeVisible()
    await userEvent.tab()
    await userEvent.keyboard('{End}')
    await expect.element(screen.getByRole('button', { name: /^Buy 80002/ })).toHaveFocus()
    send({ ...frame('live', printed(100, 3)), version: 2 })
    await expect.element(screen.getByRole('button', { name: /^Buy 80102/ })).toHaveFocus()
    send({ ...frame('live', []), version: 3 })
    await expect.element(screen.getByRole('group', { name: 'Trade list' })).toHaveFocus()
  })
})
