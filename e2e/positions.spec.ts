import { readFileSync } from 'node:fs'
import type { Page, Route } from '@playwright/test'
import type { Network } from '@tape/core/ids'
import { connectWallet, deferred, expect, expectAccessible, openMarket, panel, settled, test } from './fixtures'
import { washedText } from './contrast'
import { ACCEPTED, UNKNOWN_OID, fakeHyperliquid, replyOf, resting } from './hyperliquid'
import type { Answer, ExchangeBody } from './hyperliquid'
import { INSIDE, ZOOMED_IN, crossedEdges, sideways } from './reflow'

const UNIVERSE = (
  JSON.parse(
    readFileSync(new URL('../packages/venues/src/__fixtures__/hyperliquid.meta.json', import.meta.url), 'utf8'),
  ) as { universe: { name: string }[] }
).universe.map((asset) => asset.name)
const BTC = UNIVERSE.indexOf('BTC')
const ETH = UNIVERSE.indexOf('ETH')

const position = (coin: string, szi: string, entryPx: string, positionValue: string, unrealizedPnl: string) => ({
  type: 'oneWay',
  position: {
    coin,
    szi,
    entryPx,
    positionValue,
    unrealizedPnl,
    liquidationPx: null,
    leverage: { type: 'cross', value: 20 },
  },
})
const order = (coin: string, oid: number, fields: Record<string, unknown>) => ({
  coin,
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

const BTC_LONG = position('BTC', '0.01', '80000.0', '800.0', '0.0')
const ETH_SHORT = position('ETH', '-0.5', '3000.0', '1500.0', '0.0')
const RESTING = order('BTC', 41, {})
const TAKE_PROFIT = order('BTC', 42, {
  side: 'A',
  limitPx: '75600.0',
  sz: '0.0',
  orderType: 'Take Profit Market',
  reduceOnly: true,
  isTrigger: true,
  triggerPx: '84000.0',
  isPositionTpsl: true,
})
const SIZED_TAKE_PROFIT = order('BTC', 43, {
  side: 'A',
  limitPx: '76500.0',
  sz: '0.004',
  orderType: 'Take Profit Market',
  reduceOnly: true,
  isTrigger: true,
  triggerPx: '85000.0',
  isPositionTpsl: false,
})
const STOP_LOSS = order('BTC', 45, {
  side: 'A',
  limitPx: '68400.0',
  sz: '0.0',
  orderType: 'Stop Market',
  reduceOnly: true,
  isTrigger: true,
  triggerPx: '76000.0',
  isPositionTpsl: true,
})
const SELLING = order('BTC', 46, { side: 'A', limitPx: '90000.0' })

async function holding(
  page: Page,
  network: Network,
  positions: readonly unknown[],
  orders: readonly unknown[],
  reads: Record<string, unknown> = {},
) {
  const hyperliquid = await fakeHyperliquid(page, network)
  hyperliquid.account = {
    ...hyperliquid.account,
    clearinghouseState: state(positions),
    frontendOpenOrders: orders,
    ...reads,
  }
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await connectWallet(page, ticket.getByRole('button', { name: 'Connect wallet' }))
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(ticket.getByRole('button', { name: 'Enable trading' })).toHaveCount(0)
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeVisible()
  const account = panel(page, 'Account')
  await expect(account.getByRole('button', { name: 'Revoke trading key' })).toBeVisible()
  await expect(account.getByRole('button', { name: 'Close', exact: true }).first()).toBeVisible()
  return { hyperliquid, account }
}

/** Answers each order with the next reply queued for its asset. */
const answering = (replies: Record<number, ReturnType<typeof replyOf>[]>) => (body: ExchangeBody) =>
  replies[body.action.orders?.[0]?.a ?? -1]?.shift() ?? replyOf('close')

const SETUP = new Set(['approveAgent', 'approveBuilderFee'])
const writes = (sent: readonly ExchangeBody[]) => sent.filter((body) => !SETUP.has(body.action.type))

/** Answers the next write with `reply` and each account read after it with `after`. */
function onWrite(venue: Awaited<ReturnType<typeof fakeHyperliquid>>, reply: Answer, after: Record<string, unknown>) {
  venue.exchange = (body) => {
    if (SETUP.has(body.action.type)) return ACCEPTED
    venue.account = { ...venue.account, ...after }
    return reply
  }
}

test(
  'a take profit set on the ruler goes out for the whole position',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [])
    await account.getByRole('button', { name: 'Add TP/SL to BTC' }).click()
    const ruler = page.getByRole('dialog', { name: /^BTC Long/ })
    await expect(ruler.getByRole('slider', { name: 'Take profit' })).toHaveAttribute('aria-valuetext', 'not set')
    await expect(ruler.getByRole('button', { name: 'Set TP/SL' })).toBeDisabled()
    await settled(page)
    await expectAccessible(page)

    const takeProfit = ruler.getByRole('textbox', { name: 'Take profit price' })
    await takeProfit.fill('abc')
    await expect(takeProfit).toHaveAttribute('aria-invalid', 'true')
    await expect(takeProfit).toHaveAccessibleDescription(/\S/)
    await takeProfit.fill('84000')
    // 20x on 0.01 at 80,000 puts 40 USDC of margin up, so 4,000 up on 0.01 earns 40 USDC, 100% of it.
    await expect(ruler.getByRole('textbox', { name: 'Take profit return on margin' })).toHaveValue('100')
    await expect(ruler.getByText('Profit +40.00 USDC')).toBeVisible()
    await ruler.getByRole('button', { name: 'Set TP 84,000' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    const [sent] = writes(hyperliquid.sent)
    expect(sent?.action).toMatchObject({ type: 'order', grouping: 'positionTpsl' })
    expect(sent?.action.orders).toEqual([
      expect.objectContaining({
        a: BTC,
        b: false,
        s: '0',
        r: true,
        t: { trigger: expect.objectContaining({ triggerPx: '84000', tpsl: 'tp' }) },
      }),
    ])
  },
)

test(
  'a take profit with no answer holds Set while the venue is asked, and offers it again once the venue lacks it',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet, consoleErrors }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [])
    onWrite(hyperliquid, { abort: 'timedout' }, {})
    const status = deferred<unknown>()
    const asked: string[] = []
    hyperliquid.orderStatus = (cloid) => {
      asked.push(cloid)
      return status.promise
    }
    await account.getByRole('button', { name: 'Add TP/SL to BTC' }).click()
    const ruler = page.getByRole('dialog', { name: /^BTC Long/ })
    await ruler.getByRole('textbox', { name: 'Take profit price' }).fill('84000')
    await ruler.getByRole('button', { name: 'Set TP 84,000' }).click()

    await expect(ruler.getByRole('alert')).toContainText('Asking the venue for this order…')
    await expect.poll(() => asked).toHaveLength(1)
    await expect(ruler.getByRole('button', { name: 'Checking the venue…' })).toBeDisabled()
    await expect(ruler.getByRole('button', { name: 'Set TP 84,000' })).toHaveCount(0)
    expect(writes(hyperliquid.sent)).toHaveLength(1)

    status.resolve(UNKNOWN_OID)
    await expect(ruler.getByRole('alert')).toContainText('The venue does not show this order.')
    await expect(ruler.getByRole('button', { name: 'Send again: Set TP 84,000' })).toBeEnabled()
    expect(writes(hyperliquid.sent)).toHaveLength(1)
    expect(consoleErrors.splice(0).filter((error) => !error.includes(hyperliquid.exchangeUrl))).toEqual([])
  },
)

test(
  'an armed take profit moves five ticks per arrow and goes out as a modify',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [TAKE_PROFIT])
    await account.getByRole('button', { name: 'BTC take profit and stop loss 84,000 / —' }).click()
    const ruler = page.getByRole('dialog', { name: /^BTC Long/ })
    await expect(ruler.getByText('Armed 84,000')).toBeVisible()
    const handle = ruler.getByRole('slider', { name: 'Take profit' })
    await handle.focus()
    await page.keyboard.press('ArrowRight')
    // Five significant figures leave a one dollar tick at 84,000.
    await expect(handle).toHaveAttribute('aria-valuenow', '84005')
    await page.keyboard.press('Shift+ArrowLeft')
    await expect(handle).toHaveAttribute('aria-valuenow', '83955')
    await ruler.getByRole('button', { name: 'Replace TP 83,955' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    expect(writes(hyperliquid.sent)[0]?.action).toMatchObject({
      type: 'batchModify',
      modifies: [
        { oid: 42, order: { a: BTC, t: { trigger: expect.objectContaining({ triggerPx: '83955', tpsl: 'tp' }) } } },
      ],
    })
  },
)

test(
  'a take profit set on the ruler reads back armed in the row and the panel',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [])
    // Hyperliquid testnet's recorded answer to one positionTpsl leg.
    onWrite(hyperliquid, replyOf('positionTpslSecond'), { frontendOpenOrders: [TAKE_PROFIT] })
    await account.getByRole('button', { name: 'Add TP/SL to BTC' }).click()
    const ruler = page.getByRole('dialog', { name: /^BTC Long/ })
    await ruler.getByRole('textbox', { name: 'Take profit price' }).fill('84000')
    await ruler.getByRole('button', { name: 'Set TP 84,000' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    expect(writes(hyperliquid.sent)[0]?.action).toMatchObject({ type: 'order', grouping: 'positionTpsl' })
    expect(writes(hyperliquid.sent)[0]?.action.orders).toEqual([
      expect.objectContaining({
        a: BTC,
        b: false,
        s: '0',
        r: true,
        t: { trigger: expect.objectContaining({ triggerPx: '84000', tpsl: 'tp' }) },
      }),
    ])
    await expect(ruler.getByRole('status')).toHaveText('Take profit at 84,000')
    await expect(account.getByRole('button', { name: 'BTC take profit and stop loss 84,000 / —' })).toBeVisible()
    await expect(ruler.getByText(/^Armed 84,000/)).toBeVisible()
  },
)

// 84,000 is the take profit trigger and 76,000 the stop loss trigger in the frontendOpenOrders fixtures above.
for (const { leg, removed, kept, shownAfter, armedAfter, note } of [
  {
    leg: 'take profit',
    removed: 42,
    kept: STOP_LOSS,
    shownAfter: '— / 76,000',
    armedAfter: /^Armed 76,000/,
    note: 'Take profit removed',
  },
  {
    leg: 'stop loss',
    removed: 45,
    kept: TAKE_PROFIT,
    shownAfter: '84,000 / —',
    armedAfter: /^Armed 84,000/,
    note: 'Stop loss removed',
  },
])
  test(
    `removing an armed ${leg} cancels that leg alone and the row reads the other`,
    { tag: '@each-network' },
    async ({ page, network, wallet: _wallet }) => {
      const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [TAKE_PROFIT, STOP_LOSS])
      // Hyperliquid testnet's recorded answer to the cancel of one TP/SL leg.
      onWrite(hyperliquid, replyOf('cancelTpsl'), { frontendOpenOrders: [kept] })
      await account.getByRole('button', { name: 'BTC take profit and stop loss 84,000 / 76,000' }).click()
      const ruler = page.getByRole('dialog', { name: /^BTC Long/ })
      await ruler.getByRole('button', { name: `Cancel ${leg}` }).click()
      await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
      expect(writes(hyperliquid.sent)[0]?.action).toEqual({ type: 'cancel', cancels: [{ a: BTC, o: removed }] })
      await expect(ruler.getByRole('status')).toHaveText(note)

      await expect(account.getByRole('button', { name: `BTC take profit and stop loss ${shownAfter}` })).toBeVisible()
      await expect(ruler.getByText(armedAfter)).toBeVisible()
      await expect(ruler.getByRole('button', { name: /^Cancel (take profit|stop loss)$/ })).toHaveCount(1)
    },
  )

test(
  'cancel on an order row sends one cancel for that order and the list reads without it',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [RESTING, SELLING])
    await account.getByRole('radio', { name: 'Orders 2' }).click()
    // Hyperliquid testnet's recorded answer to a cancel that took the order off.
    onWrite(hyperliquid, replyOf('cancel'), { frontendOpenOrders: [SELLING] })
    await account
      .getByRole('row')
      .filter({ hasText: '70,000' })
      .getByRole('button', { name: 'Cancel', exact: true })
      .click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    expect(writes(hyperliquid.sent)[0]?.action).toEqual({ type: 'cancel', cancels: [{ a: BTC, o: 41 }] })
    await expect(account.getByRole('status')).toHaveText('Canceled 1')

    await expect(account.getByRole('radio', { name: 'Orders 1' })).toBeVisible()
    await expect(account.getByRole('row').filter({ hasText: '70,000' })).toHaveCount(0)
    await expect(account.getByRole('row').filter({ hasText: '90,000' })).toBeVisible()
  },
)

test(
  'cancel order inside Move sends one cancel and the order leaves the list',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [RESTING])
    await account.getByRole('radio', { name: 'Orders 1' }).click()
    await account.getByRole('button', { name: 'Move', exact: true }).click()
    const move = page.getByRole('dialog', { name: 'Move BTC Buy limit' })
    // Hyperliquid testnet's recorded answer to a cancel that took the order off.
    onWrite(hyperliquid, replyOf('cancel'), { frontendOpenOrders: [] })
    await move.getByRole('button', { name: 'Cancel order' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    expect(writes(hyperliquid.sent)[0]?.action).toEqual({ type: 'cancel', cancels: [{ a: BTC, o: 41 }] })
    await expect(account.getByText('No open orders.')).toBeVisible()
  },
)

async function closing(page: Page, network: Network, share: string, size: string, left: unknown[]) {
  const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [])
  await account.getByRole('button', { name: 'Close', exact: true }).click()
  const close = page.getByRole('dialog', { name: /^BTC Long/ })
  await close.getByRole('radio', { name: share }).click()
  await expect(close.getByRole('textbox', { name: 'Size to close' })).toHaveValue(size)
  onWrite(hyperliquid, replyOf('close'), { clearinghouseState: state(left) })
  await close.getByRole('button', { name: `Close ${size} BTC at market` }).click()
  await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
  return { hyperliquid, account, close }
}

/** Closing a long sells as an IOC limit at the fake l2Book bid 79990 less 1%, 79190.1, rounded up to the whole dollar Hyperliquid's five significant figures allow: 79191. */
const closeWire = (size: string) => [
  { a: BTC, b: false, p: '79191', s: size, r: true, t: { limit: { tif: 'Ioc' } }, c: expect.any(String) },
]

for (const { share, size, wire, left, leftShown } of [
  // 0.01 x 25% = 0.0025 sold, 0.0075 left.
  { share: '25%', size: '0.00250', wire: '0.0025', left: '0.0075', leftShown: '0.00750' },
  // 0.01 x 75% = 0.0075 sold, 0.0025 left.
  { share: '75%', size: '0.00750', wire: '0.0075', left: '0.0025', leftShown: '0.00250' },
])
  test(
    `closing ${share} at market sends that share and the row reads what is left`,
    { tag: '@each-network' },
    async ({ page, network, wallet: _wallet }) => {
      const { hyperliquid, account, close } = await closing(page, network, share, size, [
        position('BTC', left, '80000.0', '600.0', '0.0'),
      ])
      expect(writes(hyperliquid.sent)[0]?.action.orders).toEqual(closeWire(wire))
      // Hyperliquid testnet's recorded fill of a close.
      await expect(close.getByRole('status')).toHaveText('Order filled. Filled 0.00026 at 77648.0')
      await expect(account.getByRole('row', { name: new RegExp(`^BTC Long ${leftShown} BTC `) })).toBeVisible()
    },
  )

test(
  'closing all at market sends the whole position and the table reads it gone',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await closing(page, network, 'All', '0.01000', [])
    expect(writes(hyperliquid.sent)[0]?.action.orders).toEqual(closeWire('0.01'))
    await expect(account.getByText('No open positions.')).toBeVisible()
  },
)

test(
  'closing at mid rests one reduce-only order at the venue mid',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [])
    hyperliquid.exchange = () => resting(51)
    await account.getByRole('button', { name: 'Close', exact: true }).click()
    const close = page.getByRole('dialog', { name: /^BTC Long/ })
    await close.getByRole('radio', { name: 'Mid' }).click()
    await close.getByRole('button', { name: 'Close 0.01000 BTC at mid' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    // The mid of the fake l2Book, (79990 + 80000) / 2 = 79995, already on Hyperliquid's one dollar tick;
    // a mid close rests Gtc.
    expect(writes(hyperliquid.sent)[0]?.action.orders).toEqual([
      { a: BTC, b: false, p: '79995', s: '0.01', r: true, t: { limit: { tif: 'Gtc' } }, c: expect.any(String) },
    ])
    await expect(close.getByRole('status')).toHaveText('Order resting. Resting as order 51')
  },
)

test(
  'a resting order moves five ticks per arrow on the ruler and goes out as a modify',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [RESTING])
    await account.getByRole('radio', { name: 'Orders 1' }).click()
    await account.getByRole('button', { name: 'Move', exact: true }).click()
    const move = page.getByRole('dialog', { name: 'Move BTC Buy limit' })
    const handle = move.getByRole('slider', { name: 'Limit price' })
    await handle.focus()
    // Five significant figures leave a one dollar tick at 70,000, and the key step is five ticks; Shift moves ten steps.
    await page.keyboard.press('ArrowRight')
    await expect(handle).toHaveAttribute('aria-valuenow', '70005')
    await page.keyboard.press('Shift+ArrowLeft')
    await expect(handle).toHaveAttribute('aria-valuenow', '69955')
    // Hyperliquid testnet's recorded answer to a modify that rests, as order 64334777346.
    onWrite(hyperliquid, replyOf('modifyResting'), {
      frontendOpenOrders: [order('BTC', 64334777346, { limitPx: '69955.0' })],
    })
    await move.getByRole('button', { name: 'Move to 69,955' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    expect(writes(hyperliquid.sent)[0]?.action).toMatchObject({
      type: 'batchModify',
      modifies: [
        { oid: 41, order: { a: BTC, b: true, p: '69955', s: '0.002', r: false, t: { limit: { tif: 'Gtc' } } } },
      ],
    })
    await expect(account.getByRole('row').filter({ hasText: '69,955' })).toBeVisible()
  },
)

test(
  'dragging the Move handle and clicking the line send the price the handle shows',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [RESTING])
    hyperliquid.exchange = () => replyOf('modifyResting')
    await account.getByRole('radio', { name: 'Orders 1' }).click()
    await account.getByRole('button', { name: 'Move', exact: true }).click()
    const move = page.getByRole('dialog', { name: 'Move BTC Buy limit' })
    const handle = move.getByRole('slider', { name: 'Limit price' })
    const box = (await move.getByRole('group', { name: 'BTC price ruler, lower prices on the left' }).boundingBox())!
    // The track sits halfway down the ruler's 100 unit tall viewBox.
    const trackY = box.y + box.height * 0.5

    await handle.hover()
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.9, trackY)
    await page.mouse.up()
    await expect(handle).toBeFocused()
    const dragged = Number(await handle.getAttribute('aria-valuenow'))
    expect(dragged).toBeGreaterThan(70000)

    await page.mouse.click(box.x + box.width * 0.1, trackY)
    await expect(handle).not.toHaveAttribute('aria-valuenow', String(dragged))
    const clicked = Number(await handle.getAttribute('aria-valuenow'))
    expect(clicked).toBeLessThan(dragged)

    const shown = clicked.toLocaleString('en-US')
    await move.getByRole('button', { name: `Move to ${shown}` }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    expect(writes(hyperliquid.sent)[0]?.action).toMatchObject({
      type: 'batchModify',
      modifies: [{ oid: 41, order: { a: BTC, p: String(clicked) } }],
    })
  },
)

test(
  'clicking the TP/SL line above the mark of a long places the take profit',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [])
    await account.getByRole('button', { name: 'Add TP/SL to BTC' }).click()
    const ruler = page.getByRole('dialog', { name: /^BTC Long/ })
    const box = (await ruler.getByRole('group', { name: /^BTC price ruler/ }).boundingBox())!
    // The track sits halfway down the ruler's 100 unit tall viewBox.
    await page.mouse.click(box.x + box.width * 0.9, box.y + box.height * 0.5)
    await expect(ruler.getByRole('slider', { name: 'Take profit' })).not.toHaveAttribute('aria-valuetext', 'not set')
    await expect(ruler.getByRole('slider', { name: 'Stop loss' })).toHaveAttribute('aria-valuetext', 'not set')
    expect(writes(hyperliquid.sent)).toEqual([])
  },
)

for (const { what, tab, trigger, dialog } of [
  { what: 'TP/SL', tab: 'Positions 1', trigger: 'Add TP/SL to BTC', dialog: /^BTC Long/ },
  { what: 'Move', tab: 'Orders 1', trigger: 'Move', dialog: 'Move BTC Buy limit' },
  { what: 'Close all', tab: 'Positions 1', trigger: 'Close all 1', dialog: 'Close positions on Hyperliquid' },
  { what: 'Cancel all', tab: 'Orders 1', trigger: 'Cancel all', dialog: 'Cancel orders on Hyperliquid' },
])
  test(
    `Escape and a click outside close ${what}, give the focus back and send nothing`,
    { tag: '@each-network' },
    async ({ page, network, wallet: _wallet }) => {
      const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [RESTING])
      await account.getByRole('radio', { name: tab }).click()
      const opener = account.getByRole('button', { name: trigger, exact: true })
      const popover = page.getByRole('dialog', { name: dialog })
      await opener.click()
      await expect(popover).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(popover).toHaveCount(0)
      await expect(opener).toBeFocused()

      await opener.click()
      await expect(popover).toBeVisible()
      await panel(page, 'Order book').getByRole('heading', { name: 'Order book' }).click()
      await expect(popover).toHaveCount(0)
      expect(writes(hyperliquid.sent)).toEqual([])
    },
  )

test.describe('fills', () => {
  test.use({ timezoneId: 'UTC' })

  test(
    'the Fills tab lists the account recent fills',
    { tag: '@each-network' },
    async ({ page, network, wallet: _wallet }) => {
      // Hyperliquid's userFills answers in the shape of the userFillsByTime recorded for the history page.
      const recorded = JSON.parse(
        readFileSync(new URL('../packages/trade/src/__fixtures__/history.hyperliquid.json', import.meta.url), 'utf8'),
      ) as { exchanges: { body?: { type?: string }; response: unknown[] }[] }
      const fills = recorded.exchanges.find((exchange) => exchange.body?.type === 'userFillsByTime')!.response
      const { account } = await holding(page, network, [BTC_LONG], [], { userFills: fills.slice(0, 2) })
      await account.getByRole('radio', { name: 'Fills' }).click()
      const rows = account.getByRole('row').filter({ has: page.getByRole('cell') })
      // 1774947931885 ms is 2026-03-31 09:05:31.885 UTC and 1774948132164 ms is 09:08:52.164 UTC.
      await expect(rows.nth(0).getByRole('cell')).toHaveText(['SOL', 'Buy', '82.383', '0.9', '0.069102', '09:05:31'])
      await expect(rows.nth(1).getByRole('cell')).toHaveText(['SOL', 'Sell', '82.2', '0.14', '0.010725', '09:08:52'])
      await expect(rows).toHaveCount(2)
    },
  )

  test(
    'the Fills tab says when there are no fills',
    { tag: '@each-network' },
    async ({ page, network, wallet: _wallet }) => {
      const { account } = await holding(page, network, [BTC_LONG], [])
      await account.getByRole('radio', { name: 'Fills' }).click()
      await expect(account.getByText('No fills yet.')).toBeVisible()
      await settled(page)
      await expectAccessible(page)
    },
  )
})

test(
  'closing half at a limit rests one reduce-only order',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [])
    await account.getByRole('button', { name: 'Close', exact: true }).click()
    const close = page.getByRole('dialog', { name: /^BTC Long/ })
    await expect(close.getByRole('button', { name: 'Close 0.01000 BTC at market' })).toBeVisible()
    await close.getByRole('radio', { name: '50%' }).click()
    await expect(close.getByRole('textbox', { name: 'Size to close' })).toHaveValue('0.00500')
    await close.getByRole('radio', { name: 'Limit' }).click()
    await close.getByRole('textbox', { name: 'Limit price' }).fill('81000')
    // Half of 0.01 closed 1,000 above the 80,000 entry earns 5 USDC.
    await expect(
      close.getByText(/Rests as reduce only until it fills · Keeps 0\.00500 BTC · Est\. PnL \+5\.00 USDC/),
    ).toBeVisible()
    await close.getByRole('button', { name: 'Close 0.00500 BTC at 81,000' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    expect(writes(hyperliquid.sent)[0]?.action.orders).toEqual([
      { a: BTC, b: false, p: '81000', s: '0.005', r: true, t: { limit: { tif: 'Gtc' } }, c: expect.any(String) },
    ])
  },
)

test(
  'a close on its way keeps the ticket sending, and the ticket sends nothing until it answers',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [])
    const answer = deferred<Answer>()
    hyperliquid.exchange = () => answer.promise
    await account.getByRole('button', { name: 'Close', exact: true }).click()
    const close = page.getByRole('dialog', { name: /^BTC Long/ })
    await close.getByRole('button', { name: 'Close 0.01000 BTC at market' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)

    const ticket = panel(page, 'Order ticket')
    await expect(ticket.getByRole('button', { name: 'Sending…' })).toBeDisabled()
    await ticket.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit())
    expect(writes(hyperliquid.sent)).toHaveLength(1)

    answer.resolve(replyOf('close'))
    await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeVisible()
  },
)

test(
  'a close with no answer holds the close while the venue is asked, and offers it again once the venue lacks it',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet, consoleErrors }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [])
    onWrite(hyperliquid, { abort: 'timedout' }, {})
    const status = deferred<unknown>()
    const asked: string[] = []
    hyperliquid.orderStatus = (cloid) => {
      asked.push(cloid)
      return status.promise
    }
    await account.getByRole('button', { name: 'Close', exact: true }).click()
    const close = page.getByRole('dialog', { name: /^BTC Long/ })
    await close.getByRole('button', { name: 'Close 0.01000 BTC at market' }).click()

    await expect(close.getByRole('alert')).toContainText('Asking the venue for this order…')
    await expect.poll(() => asked).toHaveLength(1)
    await expect(close.getByRole('button', { name: 'Checking the venue…' })).toBeDisabled()
    await expect(close.getByRole('button', { name: 'Close 0.01000 BTC at market' })).toHaveCount(0)
    expect(writes(hyperliquid.sent)).toHaveLength(1)

    status.resolve(UNKNOWN_OID)
    await expect(close.getByRole('alert')).toContainText('The venue does not show this order.')
    onWrite(hyperliquid, replyOf('close'), { clearinghouseState: state([]) })
    await close.getByRole('button', { name: 'Send again: Close 0.01000 BTC at market' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(2)
    expect(consoleErrors.splice(0).filter((error) => !error.includes(hyperliquid.exchangeUrl))).toEqual([])
  },
)

test(
  'a close whose lookup fails sends nothing more, and Ask again asks the venue once more',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet, consoleErrors }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [])
    onWrite(hyperliquid, { abort: 'timedout' }, {})
    const asked: string[] = []
    hyperliquid.orderStatus = (cloid) => {
      asked.push(cloid)
      return {}
    }
    await account.getByRole('button', { name: 'Close', exact: true }).click()
    const close = page.getByRole('dialog', { name: /^BTC Long/ })
    await close.getByRole('button', { name: 'Close 0.01000 BTC at market' }).click()

    const alert = close.getByRole('alert')
    await expect(alert).toContainText('Could not ask the venue about this order. The venue did not answer.')
    await expect(close.getByRole('button', { name: 'Close 0.01000 BTC at market' })).toHaveCount(0)
    expect(writes(hyperliquid.sent)).toHaveLength(1)

    hyperliquid.orderStatus = (cloid) => {
      asked.push(cloid)
      return UNKNOWN_OID
    }
    await close.getByRole('button', { name: 'Ask again' }).click()
    await expect.poll(() => asked).toHaveLength(2)
    await expect(alert).toContainText('The venue does not show this order. Hyperliquid answered unknownOid')
    await expect(close.getByRole('button', { name: 'Send again: Close 0.01000 BTC at market' })).toBeEnabled()
    expect(writes(hyperliquid.sent)).toHaveLength(1)
    expect(consoleErrors.splice(0).filter((error) => !error.includes(hyperliquid.exchangeUrl))).toEqual([])
  },
)

test(
  'a part of a position worth less than the venue minimum shows on the size field and sends nothing',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [])
    await account.getByRole('button', { name: 'Close', exact: true }).click()
    const close = page.getByRole('dialog', { name: /^BTC Long/ })
    await close.getByRole('radio', { name: 'Limit' }).click()
    await close.getByRole('textbox', { name: 'Limit price' }).fill('81000')
    const size = close.getByRole('textbox', { name: 'Size to close' })
    // Hyperliquid refuses an order worth under 10 USDC, as its error responses page says. 0.0001 at 81000 is 8.10.
    await size.fill('0.0001')
    await expect(size).toHaveAccessibleDescription(/^Must be worth at least 10\b/)
    await expect(close.getByRole('button', { name: 'Close', exact: true })).toBeDisabled()
    await size.fill('0.0002')
    await expect(size).toHaveAccessibleDescription('')
    expect(writes(hyperliquid.sent)).toEqual([])
  },
)

test(
  'a resting order moves to a typed price in place',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [RESTING])
    await account.getByRole('radio', { name: 'Orders 1' }).click()
    await account.getByRole('button', { name: 'Move', exact: true }).click()
    const move = page.getByRole('dialog', { name: 'Move BTC Buy limit' })
    await expect(move.getByText('Hyperliquid moves it in place')).toBeVisible()
    await expect(move.getByRole('button', { name: 'Move order' })).toBeDisabled()
    const price = move.getByRole('textbox', { name: 'Price', exact: true })
    await price.fill('abc')
    await expect(price).toHaveAttribute('aria-invalid', 'true')
    await expect(price).toHaveAccessibleDescription(/\S/)
    await price.fill('70500')
    await move.getByRole('button', { name: 'Move to 70,500' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    expect(writes(hyperliquid.sent)[0]?.action).toMatchObject({
      type: 'batchModify',
      modifies: [
        { oid: 41, order: { a: BTC, b: true, p: '70500', s: '0.002', r: false, t: { limit: { tif: 'Gtc' } } } },
      ],
    })
  },
)

test(
  'a move with no answer holds while the venue is asked, and for good once the venue has the order',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet, consoleErrors }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [RESTING])
    await account.getByRole('radio', { name: 'Orders 1' }).click()
    await account.getByRole('button', { name: 'Move', exact: true }).click()
    const move = page.getByRole('dialog', { name: 'Move BTC Buy limit' })
    onWrite(hyperliquid, { abort: 'timedout' }, {})
    const status = deferred<unknown>()
    const asked: string[] = []
    hyperliquid.orderStatus = (cloid) => {
      asked.push(cloid)
      return status.promise
    }
    await move.getByRole('textbox', { name: 'Price', exact: true }).fill('70500')
    await move.getByRole('button', { name: 'Move to 70,500' }).click()

    await expect(move.getByRole('alert')).toContainText('Asking the venue for this order…')
    await expect.poll(() => asked).toHaveLength(1)
    await expect(move.getByRole('button', { name: 'Checking the venue…' })).toBeDisabled()
    await expect(move.getByRole('button', { name: 'Move to 70,500' })).toHaveCount(0)

    status.resolve({ status: 'order', order: { status: 'open', order: { oid: 41 } } })
    await expect(move.getByRole('alert')).toContainText('The venue has this order.')
    await expect(move.getByRole('button', { name: 'The venue has this order' })).toBeDisabled()
    expect(writes(hyperliquid.sent)).toHaveLength(1)
    expect(consoleErrors.splice(0).filter((error) => !error.includes(hyperliquid.exchangeUrl))).toEqual([])
  },
)

test(
  'moving a take profit placed with the order moves that leg at its size',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [SIZED_TAKE_PROFIT])
    await account.getByRole('radio', { name: 'Orders 1' }).click()
    await account.getByRole('button', { name: 'Move', exact: true }).click()
    const move = page.getByRole('dialog', { name: /^Move BTC Sell/ })
    await move.getByRole('textbox', { name: 'Price', exact: true }).fill('86000')
    await move.getByRole('button', { name: 'Move to 86,000' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    expect(writes(hyperliquid.sent)[0]?.action).toMatchObject({
      type: 'batchModify',
      modifies: [
        {
          oid: 43,
          order: {
            a: BTC,
            b: false,
            s: '0.004',
            r: true,
            t: { trigger: expect.objectContaining({ triggerPx: '86000', tpsl: 'tp' }) },
          },
        },
      ],
    })
    expect(writes(hyperliquid.sent).some((body) => body.action.grouping === 'positionTpsl')).toBe(false)
  },
)

test(
  'a resting order that filled in part moves at the size still open',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [RESTING])
    await account.getByRole('radio', { name: 'Orders 1' }).click()
    await account.getByRole('button', { name: 'Move', exact: true }).click()
    const move = page.getByRole('dialog', { name: 'Move BTC Buy limit' })
    await expect(move.getByRole('textbox', { name: 'Size' })).toHaveValue('0.002')
    hyperliquid.account = { ...hyperliquid.account, frontendOpenOrders: [order('BTC', 41, { sz: '0.001' })] }
    await page.clock.fastForward(10_000)
    await expect(move.getByRole('textbox', { name: 'Size' })).toHaveValue('0.001')
    await expect(move.getByRole('button', { name: 'Move order' })).toBeDisabled()
    await move.getByRole('textbox', { name: 'Price', exact: true }).fill('70500')
    await move.getByRole('button', { name: 'Move to 70,500' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    expect(writes(hyperliquid.sent)[0]?.action).toMatchObject({
      type: 'batchModify',
      modifies: [{ oid: 41, order: { a: BTC, b: true, p: '70500', s: '0.001' } }],
    })
  },
)

test(
  'close all keeps its report after the last position closes',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [])
    hyperliquid.exchange = () => replyOf('close')
    await account.getByRole('button', { name: 'Close all 1' }).click()
    const asking = page.getByRole('dialog', { name: 'Close positions on Hyperliquid' })
    hyperliquid.account = { ...hyperliquid.account, clearinghouseState: state([]) }
    await asking.getByRole('button', { name: 'Close 1 position at market' }).click()

    await expect(account.getByText('No open positions.')).toBeVisible()
    // Hyperliquid testnet's recorded fill of a close: 0.00026 at 77648.0, of a 0.01 long from 80,000,
    // so (77,648 - 80,000) x 0.00026 = -0.61 realized.
    await expect(
      page.getByRole('dialog', { name: 'Closed 1 of 1 on Hyperliquid' }).getByRole('listitem'),
    ).toContainText('Filled 0.00026 BTC at 77,648-0.61')
  },
)

test(
  'close all reports each close and retries only the refused one',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG, ETH_SHORT], [])
    hyperliquid.exchange = answering({ [BTC]: [replyOf('close')], [ETH]: [replyOf('reduceOnly'), replyOf('close')] })
    await account.getByRole('button', { name: 'Close all 2' }).click()
    const asking = page.getByRole('dialog', { name: 'Close positions on Hyperliquid' })
    await expect(asking.getByText(/^One order each, so a refusal leaves the others closed\./)).toBeVisible()
    await asking.getByRole('button', { name: 'Close 2 positions at market' }).click()

    const batch = page.getByRole('dialog', { name: 'Closed 1 of 2 on Hyperliquid' })
    // Hyperliquid testnet's recorded fill of a close: 0.00026 at 77648.0.
    await expect(batch.getByRole('listitem').filter({ hasText: 'BTC' })).toContainText('Filled 0.00026 BTC at 77,648')
    await expect(batch.getByRole('listitem').filter({ hasText: 'ETH' })).toContainText(
      'RefusedReduce only order would increase position. asset=3',
    )
    await batch.getByRole('button', { name: 'Try ETH again' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(3)
    expect(writes(hyperliquid.sent).map((body) => body.action.orders?.[0]?.a)).toEqual([BTC, ETH, ETH])
  },
)

test(
  'cancel all names the TP/SL legs it would take off',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [RESTING, TAKE_PROFIT])
    hyperliquid.exchange = () => replyOf('cancel')
    await account.getByRole('radio', { name: 'Orders 2' }).click()
    await account.getByRole('button', { name: 'Cancel all' }).click()
    const batch = page.getByRole('dialog', { name: 'Cancel orders on Hyperliquid' })
    await expect(batch.getByRole('radio', { name: 'BTC 2' })).toHaveAttribute('aria-checked', 'true')
    await expect(
      batch.getByText('1 of these is a TP/SL leg. Canceling leaves those positions unprotected.'),
    ).toBeVisible()
    await settled(page)
    await expectAccessible(page)
    await batch.getByRole('button', { name: 'Cancel 2 orders' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    expect(writes(hyperliquid.sent)[0]?.action).toEqual({
      type: 'cancel',
      cancels: [
        { a: BTC, o: 41 },
        { a: BTC, o: 42 },
      ],
    })
  },
)

test(
  'cancel all keeps its answer after the last order goes',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [RESTING])
    hyperliquid.exchange = () => replyOf('cancel')
    await account.getByRole('radio', { name: 'Orders 1' }).click()
    await account.getByRole('button', { name: 'Cancel all' }).click()
    const cancel = page.getByRole('dialog', { name: 'Cancel orders on Hyperliquid' })
    hyperliquid.account = { ...hyperliquid.account, frontendOpenOrders: [] }
    await cancel.getByRole('button', { name: 'Cancel 1 order' }).click()

    await expect(account.getByText('No open orders.')).toBeVisible()
    await expect(cancel.getByRole('button', { name: 'Done' })).toBeVisible()
  },
)

// Hyperliquid's recorded meta marks MATIC delisted, so Tape has no market for a position held in it.
const MATIC_LONG = position('MATIC', '100', '0.5', '50.0', '0.0')

test(
  'close all reports a position it could not send',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG, MATIC_LONG], [])
    hyperliquid.exchange = () => replyOf('close')
    await account.getByRole('button', { name: 'Close all 2' }).click()
    const asking = page.getByRole('dialog', { name: 'Close positions on Hyperliquid' })
    await asking.getByRole('button', { name: 'Close 2 positions at market' }).click()

    const batch = page.getByRole('dialog', { name: 'Closed 1 of 2 on Hyperliquid' })
    await expect(batch.getByRole('listitem').filter({ hasText: 'MATIC' })).toContainText(
      'Not sentTape does not list this market',
    )
    expect(writes(hyperliquid.sent)).toHaveLength(1)
  },
)

test(
  'close all says so when it could send none',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [MATIC_LONG], [])
    await account.getByRole('button', { name: 'Close all 1' }).click()
    const asking = page.getByRole('dialog', { name: 'Close positions on Hyperliquid' })
    await asking.getByRole('button', { name: 'Close 1 position at market' }).click()

    const batch = page.getByRole('dialog', { name: 'Closed 0 of 1 on Hyperliquid' })
    await expect(batch.getByRole('listitem').filter({ hasText: 'MATIC' })).toContainText(
      'Not sentTape does not list this market',
    )
    await expect(batch.getByRole('button', { name: 'Done' })).toBeVisible()
    expect(writes(hyperliquid.sent)).toEqual([])
  },
)

for (const [scope, asset] of [
  ['in profit', BTC],
  ['in loss', ETH],
] as const)
  test(
    `close all ${scope} sends only the positions ${scope}`,
    { tag: '@each-network' },
    async ({ page, network, wallet: _wallet }) => {
      const { hyperliquid, account } = await holding(
        page,
        network,
        [position('BTC', '0.01', '80000.0', '810.0', '10.0'), position('ETH', '-0.5', '3000.0', '1505.0', '-5.0')],
        [],
      )
      hyperliquid.exchange = () => replyOf('close')
      await account.getByRole('button', { name: 'Close all 2' }).click()
      const asking = page.getByRole('dialog', { name: 'Close positions on Hyperliquid' })
      await asking.getByRole('radio', { name: scope === 'in profit' ? 'In profit 1' : 'In loss 1' }).click()
      await asking.getByRole('button', { name: 'Close 1 position at market' }).click()
      await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
      expect(writes(hyperliquid.sent)[0]?.action.orders?.[0]?.a).toBe(asset)
    },
  )

test(
  'cancel all on every market cancels the orders of each market',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [RESTING, order('ETH', 44, {})])
    hyperliquid.exchange = () => replyOf('cancel')
    await account.getByRole('radio', { name: 'Orders 2' }).click()
    await account.getByRole('button', { name: 'Cancel all' }).click()
    const batch = page.getByRole('dialog', { name: 'Cancel orders on Hyperliquid' })
    await batch.getByRole('radio', { name: 'All markets 2' }).click()
    await batch.getByRole('button', { name: 'Cancel 2 orders' }).click()
    await expect.poll(() => writes(hyperliquid.sent).length).toBe(1)
    // Hyperliquid's exchange endpoint cancels by asset index and order id.
    expect(writes(hyperliquid.sent)[0]?.action).toEqual({
      type: 'cancel',
      cancels: [
        { a: BTC, o: 41 },
        { a: ETH, o: 44 },
      ],
    })
  },
)

test(
  'the positions table shows mark, return on margin and the legs',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { account } = await holding(
      page,
      network,
      [position('BTC', '0.01', '80000.0', '810.0', '10.0')],
      [TAKE_PROFIT],
    )
    // A mark of 810 / 0.01 = 81,000, and 10 USDC on 40 of margin is 25%.
    await expect(
      account.getByRole('row', { name: /^BTC Long 0\.01000 BTC 80,000 81,000 \+10\.00 \+25\.00% — / }),
    ).toBeVisible()
    await expect(account.getByRole('button', { name: 'BTC take profit and stop loss 84,000 / —' })).toContainText(
      '84,000 / —',
    )
  },
)

test(
  'a position with only legs placed with the order points to them in the orders',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { account } = await holding(page, network, [BTC_LONG], [SIZED_TAKE_PROFIT])
    await expect(account.getByRole('button', { name: 'Add TP/SL to BTC' })).toHaveCount(0)
    await account.getByRole('button', { name: 'View BTC take profit and stop loss orders' }).click()
    await expect(account.getByRole('radio', { name: 'Orders 1' })).toBeChecked()
    await expect(account.getByRole('button', { name: 'Move', exact: true })).toBeVisible()
  },
)

test(
  'a trailing stop row reads its activation and how far it trails',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    // Recorded on testnet: one trailing 800 USDC from 75,563, and one trailing 10% that waits for 90,000.
    const { frontendOpenOrders } = JSON.parse(
      readFileSync(new URL('../packages/trade/src/__fixtures__/trailing.hyperliquid.json', import.meta.url), 'utf8'),
    ) as { frontendOpenOrders: unknown[] }
    const { account } = await holding(page, network, [BTC_LONG], frontendOpenOrders)
    await account.getByRole('radio', { name: 'Orders 2' }).click()
    await expect(account.getByRole('row', { name: /Trailing stop market/ })).toHaveText([
      /Stops at 75,563 · trails 800 USDC/,
      /Activates 90,000 · trails 10%/,
    ])
  },
)

const infoUrl = ({ exchangeUrl }: { exchangeUrl: string }) => exchangeUrl.replace(/\/exchange$/, '/info')
const noAccountAnswer = (route: Route) =>
  (route.request().postDataJSON() as { type: string }).type === 'clearinghouseState'
    ? route.abort('timedout')
    : route.fallback()

test(
  'an account read that fails after a good one keeps the positions marked with their read time',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [RESTING])
    await page.route(infoUrl(hyperliquid), noAccountAnswer)
    await page.clock.fastForward(10_000)
    await expect(account.getByRole('alert')).toHaveText('Could not read the account. The venue did not answer. Retry')
    await expect(account.getByText(/^Read \d{2}:\d{2}:\d{2} UTC · \d+ s old$/)).toBeVisible()
    const row = account.getByRole('row').filter({ hasText: 'BTC' })
    await expect(row.getByRole('button', { name: 'Close', exact: true })).toBeEnabled()
    await expect(row.getByRole('button', { name: 'Add TP/SL to BTC' })).toBeDisabled()
    await expect(account.getByRole('button', { name: 'Close all 1' })).toBeEnabled()
    await account.getByRole('radio', { name: 'Orders 1' }).click()
    await expect(account.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
    await expect(account.getByRole('button', { name: 'Move', exact: true })).toBeDisabled()
    await expect(account.getByRole('button', { name: 'Cancel all' })).toBeEnabled()
  },
)

test(
  'a failed read after an empty one does not say there is no account',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const hyperliquid = await fakeHyperliquid(page, network)
    await openMarket(page, '/hyperliquid/BTC?interval=1m')
    await connectWallet(page, panel(page, 'Order ticket').getByRole('button', { name: 'Connect wallet' }))
    const account = panel(page, 'Account')
    await expect(account.getByText('No account on this venue yet. Deposit to start.')).toBeVisible()
    await page.route(infoUrl(hyperliquid), noAccountAnswer)
    await page.clock.fastForward(10_000)
    await expect(account.getByRole('alert')).toHaveText('Could not read the account. The venue did not answer. Retry')
    await expect(account.getByText('No account on this venue yet')).toHaveCount(0)
  },
)

test(
  'a position panel does not open by itself when a new position appears in that market',
  { tag: '@each-network' },
  async ({ page, network, wallet: _wallet }) => {
    const { hyperliquid, account } = await holding(page, network, [BTC_LONG], [])
    hyperliquid.exchange = () => replyOf('close')
    await account.getByRole('button', { name: 'Close', exact: true }).click()
    const close = page.getByRole('dialog', { name: /^BTC Long/ })
    hyperliquid.account = { ...hyperliquid.account, clearinghouseState: state([]) }
    await close.getByRole('button', { name: 'Close 0.01000 BTC at market' }).click()
    await expect(account.getByText('No open positions.')).toBeVisible()

    hyperliquid.account = {
      ...hyperliquid.account,
      clearinghouseState: state([position('BTC', '0.02', '81000.0', '1620.0', '0.0')]),
    }
    await page.clock.fastForward(10_000)
    await expect(account.getByRole('button', { name: 'Close', exact: true })).toBeVisible()
    await expect(page.getByRole('dialog', { name: /^BTC Long/ })).toHaveCount(0)
  },
)

for (const motion of ['no-preference', 'reduce'] as const)
  test(`a position whose size changes keeps its row readable while it washes (motion ${motion})`, async ({
    page,
    network,
    wallet: _wallet,
  }) => {
    await page.emulateMedia({ reducedMotion: motion })
    const { hyperliquid } = await holding(page, network, [BTC_LONG, ETH_SHORT], [])
    const washing = washedText(page, 'tr', 2)
    hyperliquid.account = {
      ...hyperliquid.account,
      clearinghouseState: state([
        position('BTC', '0.02', '80000.0', '1600.0', '0.0'),
        position('ETH', '-1.0', '3000.0', '3000.0', '0.0'),
      ]),
    }
    await page.clock.fastForward(10_000)
    const texts = await washing
    expect(texts.map(({ text }) => text)).toEqual(expect.arrayContaining(['Long', 'Short', 'Add TP/SL']))
    // WCAG 2.2 1.4.3: 4.5:1 for text under 24px, and every text in a position row is 12px.
    expect(texts.filter(({ ratio }) => ratio < 4.5)).toEqual([])
  })

test('at 320 px an open position neither widens the page nor pushes the close panel off screen', async ({
  page,
  network,
  wallet: _wallet,
}) => {
  const { account } = await holding(page, network, [BTC_LONG], [])
  await page.setViewportSize(ZOOMED_IN)
  expect(await sideways(page)).toBe(0)
  await account.getByRole('button', { name: 'Close', exact: true }).click()
  const close = page.getByRole('dialog', { name: /^BTC Long/ })
  await expect(close).toBeVisible()
  await settled(page)
  expect(await crossedEdges(close)).toEqual(INSIDE)
})
