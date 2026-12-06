import { readFileSync } from 'node:fs'
import type { Locator, Page, Route } from '@playwright/test'
import { connectWallet, deferred, expect, expectAccessible, openMarket, panel, test } from './fixtures'
import { ACCEPTED, UNKNOWN_OID, fakeHyperliquid, resting } from './hyperliquid'
import type { Answer, ExchangeBody } from './hyperliquid'
import { ACCOUNTS } from './wallet'

const ARBITRUM_SEPOLIA = 421614
const BTC = (
  JSON.parse(
    readFileSync(new URL('../packages/venues/src/__fixtures__/hyperliquid.meta.json', import.meta.url), 'utf8'),
  ) as { universe: { name: string }[] }
).universe.findIndex((asset) => asset.name === 'BTC')

/** Hyperliquid's names for the ticket's time in force. */
const TIF: Record<string, string> = { 'Good til canceled': 'Gtc', 'Immediate or cancel': 'Ioc', 'Post only': 'Alo' }

async function connect(page: Page) {
  const hyperliquid = await fakeHyperliquid(page, 'testnet')
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await connectWallet(page, ticket.getByRole('button', { name: 'Connect wallet' }))
  await expect(ticket.getByText('Approve a trading key')).toBeVisible()
  return { hyperliquid, ticket }
}

async function enable(page: Page) {
  const connected = await connect(page)
  await connected.ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(connected.ticket.getByRole('button', { name: 'Enable trading' })).toHaveCount(0)
  await expect(connected.ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeVisible()
  return connected
}

const orders = (sent: readonly ExchangeBody[]) => sent.filter((body) => body.action.type === 'order')

const restingOrders = (oid: number) => (body: ExchangeBody) => (body.action.type === 'order' ? resting(oid) : ACCEPTED)

async function shownOnTicket(ticket: Locator) {
  return {
    buy:
      (await ticket.getByRole('button', { name: 'Buy / Long', exact: true }).getAttribute('aria-pressed')) === 'true',
    price: await ticket.getByRole('textbox', { name: 'Price (USDC)' }).inputValue(),
    size: await ticket.getByRole('textbox', { name: 'Size (BTC)' }).inputValue(),
    tif: TIF[await ticket.getByRole('combobox').locator('option:checked').innerText()],
  }
}

test('enabling Hyperliquid has the wallet approve an agent and sends that approval', async ({ page, wallet }) => {
  const { hyperliquid, ticket } = await connect(page)
  await expectAccessible(page)
  const signAgain = ticket.locator('p[aria-live="polite"]')
  await expect(signAgain).toBeAttached()
  expect(await signAgain.evaluate((element) => getComputedStyle(element).display)).not.toBe('none')
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(ticket.getByRole('button', { name: 'Enable trading' })).toHaveCount(0)
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeVisible()
  await expectAccessible(page)

  const [approval, ...more] = wallet.askedFor('sign')
  expect(more).toEqual([])
  // The domain and message of a user-signed action, from Hyperliquid's signing docs.
  expect(approval).toEqual({
    kind: 'sign',
    from: 'alice',
    selected: 'alice',
    chainId: 1,
    typedData: {
      domain: {
        name: 'HyperliquidSignTransaction',
        version: '1',
        chainId: 1,
        verifyingContract: '0x0000000000000000000000000000000000000000',
      },
      primaryType: 'HyperliquidTransaction:ApproveAgent',
      message: {
        hyperliquidChain: 'Testnet',
        agentAddress: expect.stringMatching(/^0x[0-9a-fA-F]{40}$/),
        agentName: 'tape',
        nonce: expect.any(Number),
      },
    },
  })
  const { agentAddress, nonce } = approval!.typedData.message
  expect(hyperliquid.sent).toEqual([
    {
      action: {
        type: 'approveAgent',
        signatureChainId: '0x1',
        hyperliquidChain: 'Testnet',
        agentAddress,
        agentName: 'tape',
        nonce,
      },
      nonce,
      signature: { r: expect.any(String), s: expect.any(String), v: expect.any(Number) },
    },
  ])
})

test('a network switch with the ticket open signs the approval for the new network', async ({ page, wallet }) => {
  const { hyperliquid, ticket } = await connect(page)
  await wallet.switchChain(ARBITRUM_SEPOLIA)
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(ticket.getByRole('button', { name: 'Enable trading' })).toHaveCount(0)
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeVisible()

  const [approval] = wallet.askedFor('sign')
  expect(approval?.chainId).toBe(ARBITRUM_SEPOLIA)
  expect(approval?.typedData.domain.chainId).toBe(ARBITRUM_SEPOLIA)
  expect(hyperliquid.sent.map((body) => body.action.signatureChainId)).toEqual(['0x66eee'])
})

test('enabling Hyperliquid declined in the wallet says so, keeps Enable trading offered, signs and sends nothing, and the next try enables it', async ({
  page,
  wallet,
}) => {
  const { hyperliquid, ticket } = await connect(page)
  wallet.rejectNextSign()
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(ticket.getByRole('alert')).toContainText('You declined in the wallet.')
  await expect(ticket.getByRole('button', { name: 'Enable trading' })).toBeEnabled()
  await expectAccessible(page)
  expect(wallet.askedFor('sign')).toEqual([])
  expect(hyperliquid.sent).toEqual([])

  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(ticket.getByRole('button', { name: 'Enable trading' })).toHaveCount(0)
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeVisible()
  expect(wallet.askedFor('sign').map((ask) => ask.typedData.primaryType)).toEqual([
    'HyperliquidTransaction:ApproveAgent',
  ])
  expect(hyperliquid.sent.map((body) => body.action.type)).toEqual(['approveAgent'])
})

for (const [side, toggle] of [
  ['Buy', 'Buy / Long'],
  ['Sell', 'Sell / Short'],
] as const)
  test(`a ${side.toLowerCase()} limit order goes out with the side, price and size the ticket shows`, async ({
    page,
    wallet,
  }) => {
    const { hyperliquid, ticket } = await enable(page)
    hyperliquid.exchange = () => resting(7)
    await ticket.getByRole('button', { name: toggle, exact: true }).click()
    await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill(side === 'Buy' ? '70000' : '90000')
    await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
    await expect(ticket.getByText('Notional')).toBeVisible()
    const screen = await shownOnTicket(ticket)
    expect(screen).toEqual({
      buy: side === 'Buy',
      price: side === 'Buy' ? '70000' : '90000',
      size: '0.002',
      tif: 'Gtc',
    })

    await ticket.getByRole('button', { name: `${toggle} BTC` }).click()
    await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 7')
    await expectAccessible(page)
    expect(orders(hyperliquid.sent).map((body) => body.action)).toEqual([
      {
        type: 'order',
        orders: [
          {
            a: BTC,
            b: screen.buy,
            p: screen.price,
            s: screen.size,
            r: false,
            t: { limit: { tif: screen.tif } },
            c: expect.stringMatching(/^0x[0-9a-f]{32}$/),
          },
        ],
        grouping: 'na',
      },
    ])
    expect(wallet.askedFor('sign')).toHaveLength(1)
  })

test('reduce only set on a limit order survives a trip through trailing stop and goes out as r', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => resting(7)
  const reduceOnly = ticket.getByRole('checkbox', { name: 'Reduce only' })
  const limit = page.getByRole('radio', { name: 'Limit', exact: true })
  const trailing = page.getByRole('radio', { name: 'Trailing stop', exact: true })
  await trailing.click()
  await expect(reduceOnly).toBeChecked()
  await limit.click()
  await expect(reduceOnly).not.toBeChecked()

  await reduceOnly.check()
  await trailing.click()
  await expect(reduceOnly).toBeChecked()
  await limit.click()
  await expect(reduceOnly).toBeChecked()

  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
  await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 7')
  expect(orders(hyperliquid.sent).map((body) => body.action.orders?.[0])).toEqual([
    {
      a: BTC,
      b: true,
      p: '70000',
      s: '0.002',
      r: true,
      t: { limit: { tif: 'Gtc' } },
      c: expect.stringMatching(/^0x[0-9a-f]{32}$/),
    },
  ])
})

for (const [label, wire] of [
  ['Immediate or cancel', 'Ioc'],
  ['Post only', 'Alo'],
] as const)
  test(`a limit order with ${label.toLowerCase()} goes out as ${wire}`, async ({ page, wallet: _wallet }) => {
    const { hyperliquid, ticket } = await enable(page)
    hyperliquid.exchange = () => resting(7)
    await ticket.getByRole('combobox', { name: 'Time in force' }).selectOption({ label })
    await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
    await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
    await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
    await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 7')
    const [order] = orders(hyperliquid.sent).map((body) => body.action.orders?.[0])
    expect(order?.t).toEqual({ limit: { tif: wire } })
    expect(order?.r).toBe(false)
  })

test('Enter in the size field sends one order', async ({ page, wallet }) => {
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => resting(7)
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  const size = ticket.getByRole('textbox', { name: 'Size (BTC)' })
  await size.fill('0.002')
  await size.press('Enter')
  await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 7')
  expect(orders(hyperliquid.sent)).toHaveLength(1)
  expect(wallet.askedFor('sign')).toHaveLength(1)
})

test('a scale order sends one leg per row of the list the ticket shows', async ({ page, wallet: _wallet }) => {
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => ({
    json: {
      status: 'ok',
      response: { type: 'order', data: { statuses: [1, 2, 3].map((oid) => ({ resting: { oid } })) } },
    },
  })
  await page.getByRole('radio', { name: 'Scale', exact: true }).click()
  await ticket.getByRole('textbox', { name: 'Start price' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'End price' }).fill('72000')
  await ticket.getByRole('textbox', { name: 'Orders' }).fill('3')
  await ticket.getByRole('textbox', { name: 'Total size (BTC)' }).fill('0.003')
  const list = ticket.getByRole('list', { name: 'Scale orders' })
  await expect(list).toBeVisible()
  const legs = list.getByRole('listitem')
  await expect(legs).toHaveCount(3)

  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
  await expect(ticket.getByRole('status')).toContainText('3 resting')
  // Three buys stepping evenly from 70000 to 72000, the 0.003 total split evenly at skew 1: 0.001 each, summing to the total.
  const leg = (price: string) => ({
    a: BTC,
    b: true,
    p: price,
    s: '0.001',
    r: false,
    t: { limit: { tif: 'Gtc' } },
    c: expect.stringMatching(/^0x[0-9a-f]{32}$/),
  })
  expect(orders(hyperliquid.sent).map((body) => body.action)).toEqual([
    { type: 'order', orders: [leg('70000'), leg('71000'), leg('72000')], grouping: 'na' },
  ])
  expect(new Set(orders(hyperliquid.sent)[0]?.action.orders?.map((sent) => sent.c)).size).toBe(3)
})

test('a market buy goes out as an IOC limit at the ask plus the slippage the ticket shows', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => ({
    json: {
      status: 'ok',
      response: { type: 'order', data: { statuses: [{ filled: { totalSz: '0.002', avgPx: '80000.0', oid: 9 } }] } },
    },
  })
  await page.getByRole('radio', { name: 'Market', exact: true }).click()
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await expect(ticket.getByRole('radio', { name: '1%', exact: true })).toBeChecked()

  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
  await expect(ticket.getByRole('status')).toHaveText('Order filled. Filled 0.002 at 80000.0')
  await expectAccessible(page)
  // Hyperliquid has no market order type: its own UI sends an IOC limit. The ask 80000 plus 1% is 80800.
  expect(orders(hyperliquid.sent).map((body) => body.action.orders)).toEqual([
    [{ a: BTC, b: true, p: '80800', s: '0.002', r: false, t: { limit: { tif: 'Ioc' } }, c: expect.any(String) }],
  ])
})

test('a market buy at 0.5% slippage goes out as an IOC limit at the ask plus 0.5%', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => ({
    json: {
      status: 'ok',
      response: { type: 'order', data: { statuses: [{ filled: { totalSz: '0.002', avgPx: '80000.0', oid: 9 } }] } },
    },
  })
  await page.getByRole('radio', { name: 'Market', exact: true }).click()
  await ticket
    .getByRole('radiogroup', { name: 'Max slippage' })
    .getByRole('radio', { name: '0.5%', exact: true })
    .click()
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
  await expect(ticket.getByRole('status')).toHaveText('Order filled. Filled 0.002 at 80000.0')
  // The ask 80000 plus 0.5% is 80400, already on the one dollar tick five significant figures leave at this price.
  expect(orders(hyperliquid.sent).map((body) => body.action.orders)).toEqual([
    [{ a: BTC, b: true, p: '80400', s: '0.002', r: false, t: { limit: { tif: 'Ioc' } }, c: expect.any(String) }],
  ])
})

test('take profit and stop loss ride with the order as reduce-only market triggers', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => ({
    json: {
      status: 'ok',
      response: {
        type: 'order',
        data: { statuses: [{ resting: { oid: 1 } }, 'waitingForTrigger', 'waitingForTrigger'] },
      },
    },
  })
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('checkbox', { name: 'Take profit and stop loss' }).check()
  await ticket.getByRole('textbox', { name: 'Take profit' }).fill('75000')
  await ticket.getByRole('textbox', { name: 'Stop loss' }).fill('65000')

  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
  await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 1')
  await expectAccessible(page)
  // A trigger fills at market, bounded 10% past the trigger as Hyperliquid's UI does: 75000 and 65000 less 10%.
  const trigger = (tpsl: 'tp' | 'sl', triggerPx: string, bound: string) => ({
    a: BTC,
    b: false,
    p: bound,
    s: '0.002',
    r: true,
    t: { trigger: { isMarket: true, triggerPx, tpsl } },
  })
  expect(orders(hyperliquid.sent).map((body) => body.action)).toEqual([
    {
      type: 'order',
      orders: [
        { a: BTC, b: true, p: '70000', s: '0.002', r: false, t: { limit: { tif: 'Gtc' } }, c: expect.any(String) },
        trigger('tp', '75000', '67500'),
        trigger('sl', '65000', '58500'),
      ],
      grouping: 'normalTpsl',
    },
  ])
})

test('two take profits ride with the order, each closing its share of the size', async ({ page, wallet: _wallet }) => {
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => ({
    json: {
      status: 'ok',
      response: {
        type: 'order',
        data: { statuses: [{ resting: { oid: 1 } }, 'waitingForFill', 'waitingForFill'] },
      },
    },
  })
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('checkbox', { name: 'Take profit and stop loss' }).check()
  await ticket.getByRole('button', { name: 'Add take profit' }).click()
  await expect(ticket.getByRole('button', { name: 'Add take profit' })).toHaveCount(0)
  for (const [leg, price, share] of [
    [1, '75000', '60'],
    [2, '76000', '40'],
  ] as const) {
    await ticket.getByRole('textbox', { name: `Take profit ${leg}`, exact: true }).fill(price)
    await ticket.getByRole('textbox', { name: `Size ${leg} (%)` }).fill(share)
  }
  await expect(ticket.getByRole('list', { name: 'Take profit sizes' }).getByRole('listitem')).toHaveText([
    /^75000\s*0\.00120$/,
    /^76000\s*0\.00080$/,
  ])
  await expectAccessible(page)

  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
  await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 1')
  const takeProfit = (triggerPx: string, bound: string, size: string) => ({
    a: BTC,
    b: false,
    p: bound,
    s: size,
    r: true,
    t: { trigger: { isMarket: true, triggerPx, tpsl: 'tp' } },
  })
  expect(orders(hyperliquid.sent).map((body) => body.action)).toEqual([
    {
      type: 'order',
      orders: [
        { a: BTC, b: true, p: '70000', s: '0.002', r: false, t: { limit: { tif: 'Gtc' } }, c: expect.any(String) },
        takeProfit('75000', '67500', '0.0012'),
        takeProfit('76000', '68400', '0.0008'),
      ],
      grouping: 'normalTpsl',
    },
  ])
})

for (const width of [1440, 375])
  test(`two take profit rows stay inside the ticket ${width} px wide`, async ({ page, wallet: _wallet }) => {
    await page.setViewportSize({ width, height: 900 })
    const { ticket } = await enable(page)
    await ticket.getByRole('checkbox', { name: 'Take profit and stop loss' }).check()
    await ticket.getByRole('button', { name: 'Add take profit' }).click()
    await expect(ticket.getByRole('button', { name: 'Remove take profit 2' })).toBeVisible()
    const past = await ticket.evaluate((section) => {
      const edge = section.getBoundingClientRect()
      return [...section.querySelectorAll('*')]
        .filter((element) => {
          const box = element.getBoundingClientRect()
          if (getComputedStyle(element).position === 'fixed') return false
          return box.width > 0 && (box.right > edge.right + 0.5 || box.left < edge.left - 0.5)
        })
        .map((element) => element.getAttribute('aria-label') ?? element.tagName)
    })
    expect(past).toEqual([])
  })

test('a stop loss takes one of the two trigger slots, and two take profits with it send nothing', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('checkbox', { name: 'Take profit and stop loss' }).check()
  const stopLoss = ticket.getByRole('textbox', { name: 'Stop loss' })
  await stopLoss.fill('65000')
  await expect(ticket.getByRole('button', { name: 'Add take profit' })).toHaveCount(0)
  await stopLoss.fill('')
  await ticket.getByRole('button', { name: 'Add take profit' }).click()
  await ticket.getByRole('textbox', { name: 'Take profit 1', exact: true }).fill('75000')
  await ticket.getByRole('textbox', { name: 'Take profit 2', exact: true }).fill('76000')
  await stopLoss.fill('65000')

  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
  await expect(ticket.getByRole('alert')).toContainText('Take profits: At most 1 with a stop loss on this venue')
  expect(orders(hyperliquid.sent)).toEqual([])
})

test('an order Tape refuses says it was not sent, and the note goes once the order changes', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('checkbox', { name: 'Take profit and stop loss' }).check()
  await ticket.getByRole('button', { name: 'Add take profit' }).click()
  await ticket.getByRole('textbox', { name: 'Take profit 1', exact: true }).fill('75000')
  await ticket.getByRole('textbox', { name: 'Take profit 2', exact: true }).fill('76000')
  const stopLoss = ticket.getByRole('textbox', { name: 'Stop loss' })
  await stopLoss.fill('65000')

  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
  const alert = ticket.getByRole('alert')
  await expect(alert).toContainText('Not sent. Fix this first.')
  await expect(alert).toContainText('Take profits: At most 1 with a stop loss on this venue')
  await expect(alert).not.toContainText('The venue rules reject')
  await stopLoss.fill('')
  await expect(alert).toHaveCount(0)
  expect(orders(hyperliquid.sent)).toEqual([])
})

test('take profit sizes that miss the order size stop in the ticket and send nothing', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('checkbox', { name: 'Take profit and stop loss' }).check()
  await ticket.getByRole('button', { name: 'Add take profit' }).click()
  await ticket.getByRole('textbox', { name: 'Take profit 1', exact: true }).fill('75000')
  await ticket.getByRole('textbox', { name: 'Take profit 2', exact: true }).fill('76000')
  await ticket.getByRole('textbox', { name: 'Size 2 (%)' }).fill('20')

  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
  await expect(ticket.getByRole('alert')).toContainText(
    'Take profits: Sizes add up to 70%, so 0.00060 BTC has no take profit',
  )
  expect(orders(hyperliquid.sent)).toEqual([])
})

test('a take profit or stop loss on the wrong side of the touch shows on its field and sends nothing', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  await page.getByRole('radio', { name: 'Market', exact: true }).click()
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('checkbox', { name: 'Take profit and stop loss' }).check()
  const takeProfit = ticket.getByRole('textbox', { name: 'Take profit' })
  await takeProfit.fill('70000')
  await expect(takeProfit).toHaveAccessibleDescription('Must be above the ask')
  const stopLoss = ticket.getByRole('textbox', { name: 'Stop loss' })
  await stopLoss.fill('90000')
  await expect(stopLoss).toHaveAccessibleDescription('Must be below the bid')

  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
  await expect(ticket.getByRole('alert')).toContainText('Take profit: Must be above the ask')
  await expectAccessible(page)
  expect(orders(hyperliquid.sent)).toEqual([])
})

test('an order worth less than the venue minimum shows on the size field and is not sent', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  const size = ticket.getByRole('textbox', { name: 'Size (BTC)' })
  // Hyperliquid refuses an order worth under 10 USDC, as its docs on order value say. 0.0001 at 70000 is 7.
  await size.fill('0.0001')
  await expect(size).toHaveAccessibleDescription(/^Must be worth at least 10\b/)
  const buy = ticket.getByRole('button', { name: 'Buy / Long BTC' })
  await expect(buy).toBeEnabled()
  await buy.click()
  await expect(ticket.getByRole('alert')).toContainText('Size: Must be worth at least 10')
  expect(orders(hyperliquid.sent)).toEqual([])
  await expect(size).toHaveAttribute('aria-invalid', 'true')
  await size.fill('0.0002')
  await expect(size).toHaveAccessibleDescription('Step 0.00001')
  expect(orders(hyperliquid.sent)).toEqual([])
})

test('a connected ticket with a bad price or size keeps the submit off, says what to fix, and sends nothing', async ({
  page,
  wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  const buy = ticket.getByRole('button', { name: 'Buy / Long BTC' })
  const price = ticket.getByRole('textbox', { name: 'Price (USDC)' })
  const size = ticket.getByRole('textbox', { name: 'Size (BTC)' })
  await price.fill('1.23')
  await size.fill('0.002')
  await expect(buy).toBeDisabled()
  await expect(buy).toHaveAccessibleDescription('Fix price to send.')

  await price.fill('70000')
  await size.fill('0.000001')
  await expect(buy).toHaveAccessibleDescription('Fix size to send.')

  await price.fill('1.23')
  await expect(buy).toHaveAccessibleDescription('Fix price and size to send.')
  await expect(buy).toBeDisabled()
  await ticket.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit())
  expect(orders(hyperliquid.sent)).toEqual([])
  expect(wallet.askedFor('sign')).toHaveLength(1)
})

const trailingStops = (sent: readonly ExchangeBody[]) =>
  sent.filter((body) => body.action.type === 'trailingStop').map((body) => body.action)

test('a trailing stop goes out as a native trailingStop action with the retracement the ticket shows', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => ({ json: { status: 'ok', response: { type: 'trailingStop', data: { oid: 77738308 } } } })
  await ticket.getByRole('button', { name: 'Sell / Short', exact: true }).click()
  await page.getByRole('radio', { name: 'Trailing stop', exact: true }).click()
  await expect(ticket.getByRole('checkbox', { name: 'Reduce only' })).toBeChecked()
  await expect(ticket.getByRole('combobox')).toHaveCount(0)
  await expect(ticket.getByRole('checkbox', { name: 'Take profit and stop loss' })).toHaveCount(0)
  await ticket.getByRole('textbox', { name: 'Retracement (%)' }).fill('1.5')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  const sell = ticket.getByRole('button', { name: 'Sell / Short BTC' })
  await sell.click()
  await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 77738308')
  await expectAccessible(page)

  await ticket.getByRole('radio', { name: 'USDC', exact: true }).click()
  await ticket.getByRole('textbox', { name: 'Retracement (USDC)' }).fill('800')
  await ticket.getByRole('textbox', { name: 'Activation price (USDC)' }).fill('82000')
  await sell.click()
  await expect.poll(() => trailingStops(hyperliquid.sent)).toHaveLength(2)
  expect(trailingStops(hyperliquid.sent)).toEqual([
    {
      type: 'trailingStop',
      asset: BTC,
      isBuy: false,
      sz: '0.002',
      reduceOnly: true,
      retracement: { pct: '1.5%' },
      activationPx: null,
    },
    {
      type: 'trailingStop',
      asset: BTC,
      isBuy: false,
      sz: '0.002',
      reduceOnly: true,
      retracement: { px: '800' },
      activationPx: '82000',
    },
  ])
})

test('a retracement of 0 or 100% stops in the ticket and sends nothing', async ({ page, wallet: _wallet }) => {
  const { hyperliquid, ticket } = await enable(page)
  await page.getByRole('radio', { name: 'Trailing stop', exact: true }).click()
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  const retracement = ticket.getByRole('textbox', { name: 'Retracement (%)' })
  const buy = ticket.getByRole('button', { name: 'Buy / Long BTC' })
  for (const value of ['0', '100']) {
    await retracement.fill(value)
    await expect(retracement).toHaveAccessibleDescription('Above 0 and below 100% From the best price')
    await expect(buy).toBeDisabled()
    await expect(buy).toHaveAccessibleDescription('Fix retracement to send.')
  }
  await retracement.fill('1')
  await expect(buy).toBeEnabled()
  await expect(buy).toHaveAccessibleDescription('')
  expect(trailingStops(hyperliquid.sent)).toEqual([])
})

test('switching the retracement unit checks the value against the unit picked', async ({ page, wallet: _wallet }) => {
  const { ticket } = await enable(page)
  await page.getByRole('radio', { name: 'Trailing stop', exact: true }).click()
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  const buy = ticket.getByRole('button', { name: 'Buy / Long BTC' })
  const percent = ticket.getByRole('textbox', { name: 'Retracement (%)' })
  await percent.fill('800')
  await expect(percent).toHaveAccessibleDescription('Above 0 and below 100% From the best price')
  await expect(buy).toBeDisabled()
  await ticket.getByRole('radio', { name: 'USDC', exact: true }).click()
  await expect(ticket.getByRole('textbox', { name: 'Retracement (USDC)' })).toHaveAccessibleDescription(
    'From the best price',
  )
  await expect(buy).toBeEnabled()
})

test('a trailing stop write that times out is found by side, size and time, since it carries no client id', async ({
  page,
  wallet: _wallet,
  consoleErrors,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  // A historicalOrders entry as Hyperliquid testnet answered for a trailing stop, stamped when it was sent.
  hyperliquid.exchange = (body) => {
    const order = { coin: 'BTC', side: 'B', origSz: '0.002', oid: 77738308, timestamp: body.nonce }
    hyperliquid.account = {
      ...hyperliquid.account,
      historicalOrders: [{ order: { ...order, orderType: 'Trailing Stop Market', cloid: null }, status: 'open' }],
    }
    return { abort: 'timedout' }
  }
  const asked: string[] = []
  hyperliquid.orderStatus = (cloid) => {
    asked.push(cloid)
    return UNKNOWN_OID
  }
  await page.getByRole('radio', { name: 'Trailing stop', exact: true }).click()
  await ticket.getByRole('textbox', { name: 'Retracement (%)' }).fill('1')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()

  const alert = ticket.getByRole('alert')
  await expect(alert).toContainText(
    'Sent, but no answer came back. Check positions, orders and fills before sending again.',
  )
  await expect(alert).toContainText('The venue has this order. Trailing stop 77738308 open. Do not send it again.')
  await expect(ticket.getByRole('button', { name: 'The venue has this order' })).toBeDisabled()
  expect(asked).toEqual([])
  expect(trailingStops(hyperliquid.sent)).toHaveLength(1)
  expect(consoleErrors.splice(0).filter((error) => !error.includes(hyperliquid.exchangeUrl))).toEqual([])
})

test('three clicks in one tick send one order, and the next goes after the answer', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  const answer = deferred<Answer>()
  hyperliquid.exchange = () => answer.promise
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  const buy = ticket.getByRole('button', { name: 'Buy / Long BTC' })
  await expect(ticket.getByRole('status')).toHaveCount(1)
  await expect(ticket.getByRole('status')).toBeEmpty()
  await buy.evaluate((button: HTMLButtonElement) => {
    button.click()
    button.click()
    button.click()
  })
  await expect(ticket.getByRole('button', { name: 'Sending…' })).toBeDisabled()
  await expect(ticket.getByRole('textbox', { name: 'Price (USDC)' })).toBeDisabled()
  expect(orders(hyperliquid.sent)).toHaveLength(1)

  answer.resolve(resting(7))
  await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 7')
  await expect(ticket.getByRole('status')).toHaveAttribute('aria-live', 'assertive')
  hyperliquid.exchange = () => resting(8)
  await buy.click()
  await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 8')
  expect(orders(hyperliquid.sent)).toHaveLength(2)
})

test('an order on its way keeps the ticket sending on another market, and its answer shows back on its own', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  const answer = deferred<Answer>()
  hyperliquid.exchange = () => answer.promise
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
  await expect(ticket.getByRole('button', { name: 'Sending…' })).toBeDisabled()

  const market = page.getByRole('navigation', { name: 'Market' })
  await market.getByRole('link', { name: 'ETH', exact: true }).click()
  await expect(page).toHaveURL(/\/hyperliquid\/ETH/)
  await expect(ticket.getByRole('button', { name: 'Sending…' })).toBeDisabled()
  await ticket.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit())
  expect(orders(hyperliquid.sent)).toHaveLength(1)

  answer.resolve(resting(7))
  await expect(ticket.getByRole('button', { name: 'Buy / Long ETH' })).toBeVisible()
  await expect(ticket.getByRole('status')).toBeEmpty()

  await market.getByRole('link', { name: 'BTC', exact: true }).click()
  await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 7')
  expect(orders(hyperliquid.sent)).toHaveLength(1)
})

test('a timed out order still shows its unknown outcome after a market switch, and the same order typed again asks to send again', async ({
  page,
  wallet: _wallet,
  consoleErrors,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  const answer = deferred<Answer>()
  hyperliquid.exchange = () => answer.promise
  hyperliquid.orderStatus = () => UNKNOWN_OID
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
  await expect(ticket.getByRole('button', { name: 'Sending…' })).toBeDisabled()

  const market = page.getByRole('navigation', { name: 'Market' })
  await market.getByRole('link', { name: 'ETH', exact: true }).click()
  await expect(page).toHaveURL(/\/hyperliquid\/ETH/)
  await expect(ticket.getByRole('button', { name: 'Sending…' })).toBeDisabled()
  answer.resolve({ abort: 'timedout' })
  await expect(ticket.getByRole('button', { name: 'Buy / Long ETH' })).toBeVisible()

  await market.getByRole('link', { name: 'BTC', exact: true }).click()
  const alert = ticket.getByRole('alert')
  await expect(alert).toContainText('Sent, but no answer came back.')
  await expect(alert).toContainText('The venue does not show this order. Hyperliquid answered unknownOid')

  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await expect(ticket.getByRole('button', { name: 'Send again: Buy / Long BTC' })).toBeEnabled()
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC', exact: true })).toHaveCount(0)
  expect(orders(hyperliquid.sent)).toHaveLength(1)
  expect(consoleErrors.splice(0).filter((error) => !error.includes(hyperliquid.exchangeUrl))).toEqual([])
})

test('an order refused because the trading key expired keeps the draft through enabling trading again', async ({
  page,
  wallet: _wallet,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  // Hyperliquid refuses an order signed by an agent it no longer holds, naming the wallet that does not exist.
  hyperliquid.exchange = () => ({
    json: { status: 'err', response: 'User or API Wallet 0x0000000000000000000000000000000000000001 does not exist.' },
  })
  const price = ticket.getByRole('textbox', { name: 'Price (USDC)' })
  const size = ticket.getByRole('textbox', { name: 'Size (BTC)' })
  await price.fill('70000')
  await size.fill('0.002')
  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()

  const enableAgain = ticket.getByRole('button', { name: 'Enable trading' })
  await expect(enableAgain).toBeVisible()
  await expect(price).toHaveValue('70000')
  await expect(size).toHaveValue('0.002')

  hyperliquid.exchange = restingOrders(9)
  await enableAgain.click()
  await expect(enableAgain).toHaveCount(0)
  await expect(price).toHaveValue('70000')
  await expect(size).toHaveValue('0.002')
  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()
  await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 9')
})

test('a rejected order says so beside the submit button, with the venue words', async ({ page, wallet: _wallet }) => {
  const { hyperliquid, ticket } = await enable(page)
  // Hyperliquid answers a refused order with status ok and an error per order, as its exchange endpoint docs show.
  hyperliquid.exchange = () => ({
    json: {
      status: 'ok',
      response: { type: 'order', data: { statuses: [{ error: 'Insufficient margin to place order. asset=3' }] } },
    },
  })
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()

  const alert = ticket.getByRole('alert')
  await expect(alert).toContainText('Rejected. Not enough margin for this order.')
  await expect(alert).toContainText('Insufficient margin to place order. asset=3')
  const [note, button] = await Promise.all([
    alert.boundingBox(),
    ticket.getByRole('button', { name: 'Buy / Long BTC' }).boundingBox(),
  ])
  expect(button!.y - (note!.y + note!.height)).toBeLessThan(16)
})

test('a write that times out shows an unknown outcome and asks the venue by client id', async ({
  page,
  wallet: _wallet,
  consoleErrors,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => ({ abort: 'timedout' })
  const asked: string[] = []
  hyperliquid.orderStatus = (cloid) => {
    asked.push(cloid)
    return UNKNOWN_OID
  }
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()

  const alert = ticket.getByRole('alert')
  await expect(alert).toContainText(
    'Sent, but no answer came back. Check positions, orders and fills before sending again.',
  )
  await expect(alert).toContainText('The venue does not show this order. Hyperliquid answered unknownOid')
  await expectAccessible(page)
  const [order] = orders(hyperliquid.sent).map((body) => body.action)
  expect(asked).toEqual([order?.orders?.[0]?.c])
  expect(consoleErrors.splice(0).filter((error) => !error.includes(hyperliquid.exchangeUrl))).toEqual([])
})

test('while the venue is asked about a timed out order, the ticket sends nothing', async ({
  page,
  wallet: _wallet,
  consoleErrors,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => ({ abort: 'timedout' })
  const status = deferred<unknown>()
  const asked: string[] = []
  hyperliquid.orderStatus = (cloid) => {
    asked.push(cloid)
    return status.promise
  }
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  const buy = ticket.getByRole('button', { name: 'Buy / Long BTC' })
  await buy.click()

  await expect(ticket.getByRole('alert')).toContainText('Asking the venue for this order…')
  await expect.poll(() => asked).toHaveLength(1)
  await expect(ticket.getByRole('button', { name: 'Checking the venue…' })).toBeDisabled()
  await ticket.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit())
  expect(orders(hyperliquid.sent)).toHaveLength(1)

  status.resolve(UNKNOWN_OID)
  await expect(ticket.getByRole('alert')).toContainText('The venue does not show this order.')
  await expect(ticket.getByRole('button', { name: 'Send again: Buy / Long BTC' })).toBeEnabled()
  hyperliquid.exchange = () => resting(8)
  await ticket.getByRole('button', { name: 'Send again: Buy / Long BTC' }).click()
  await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 8')
  const [first, again] = orders(hyperliquid.sent).map((body) => body.action.orders?.[0])
  expect(orders(hyperliquid.sent)).toHaveLength(2)
  expect([again?.p, again?.s, again?.b]).toEqual([first?.p, first?.s, first?.b])
  expect(consoleErrors.splice(0).filter((error) => !error.includes(hyperliquid.exchangeUrl))).toEqual([])
})

test('when the venue has a timed out order, resend holds until the trader changes the order', async ({
  page,
  wallet: _wallet,
  consoleErrors,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => ({ abort: 'timedout' })
  hyperliquid.orderStatus = () => ({ status: 'order', order: { status: 'open', order: { oid: 7 } } })
  const price = ticket.getByRole('textbox', { name: 'Price (USDC)' })
  await price.fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()

  await expect(ticket.getByRole('alert')).toContainText('The venue has this order.')
  await expect(ticket.getByRole('button', { name: 'The venue has this order' })).toBeDisabled()
  await ticket.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit())
  expect(orders(hyperliquid.sent)).toHaveLength(1)

  await price.fill('70100')
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC', exact: true })).toBeEnabled()
  hyperliquid.exchange = () => resting(8)
  await ticket.getByRole('button', { name: 'Buy / Long BTC', exact: true }).click()
  await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 8')
  const [held, edited] = orders(hyperliquid.sent).map((body) => body.action.orders?.[0])
  expect(orders(hyperliquid.sent)).toHaveLength(2)
  expect(edited?.p).toBe('70100')
  expect(edited?.c).not.toBe(held?.c)
  expect(consoleErrors.splice(0).filter((error) => !error.includes(hyperliquid.exchangeUrl))).toEqual([])
})

test('a timed out order whose lookup fails holds the resend, and Ask again asks the venue once more', async ({
  page,
  wallet: _wallet,
  consoleErrors,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => ({ abort: 'timedout' })
  const asked: string[] = []
  hyperliquid.orderStatus = (cloid) => {
    asked.push(cloid)
    return {}
  }
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()

  const alert = ticket.getByRole('alert')
  await expect(alert).toContainText('Could not ask the venue about this order. The venue did not answer.')
  await expect(alert).not.toContainText('Nothing was sent')
  await expect(ticket.getByRole('button', { name: /^Send again/ })).toHaveCount(0)
  await ticket.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit())
  expect(orders(hyperliquid.sent)).toHaveLength(1)
  await expectAccessible(page)

  hyperliquid.orderStatus = (cloid) => {
    asked.push(cloid)
    return UNKNOWN_OID
  }
  await ticket.getByRole('button', { name: 'Ask again' }).click()
  await expect.poll(() => asked).toHaveLength(2)
  await expect(alert).toContainText('The venue does not show this order. Hyperliquid answered unknownOid')
  await expect(ticket.getByRole('button', { name: 'Send again: Buy / Long BTC' })).toBeEnabled()
  expect(orders(hyperliquid.sent)).toHaveLength(1)
  expect(consoleErrors.splice(0).filter((error) => !error.includes(hyperliquid.exchangeUrl))).toEqual([])
})

test('a timed out order whose lookup keeps failing keeps holding the resend after each Ask again', async ({
  page,
  wallet: _wallet,
  consoleErrors,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  hyperliquid.exchange = () => ({ abort: 'timedout' })
  const asked: string[] = []
  hyperliquid.orderStatus = (cloid) => {
    asked.push(cloid)
    return {}
  }
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  await ticket.getByRole('button', { name: 'Buy / Long BTC' }).click()

  const alert = ticket.getByRole('alert')
  const askAgain = ticket.getByRole('button', { name: 'Ask again' })
  await expect(alert).toContainText('Could not ask the venue about this order. The venue did not answer.')
  await askAgain.click()
  await expect.poll(() => asked).toHaveLength(2)
  await expect(alert).toContainText('Could not ask the venue about this order. The venue did not answer.')
  await expect(askAgain).toBeEnabled()
  await expect(ticket.getByRole('button', { name: /^Send again/ })).toHaveCount(0)
  expect(orders(hyperliquid.sent)).toHaveLength(1)
  expect(consoleErrors.splice(0).filter((error) => !error.includes(hyperliquid.exchangeUrl))).toEqual([])
})

const SENT_OFFLINE: Record<string, number> = { chromium: 1, firefox: 0, webkit: 1 }

test('an order clicked offline fails at once and is not sent again when the network returns', async ({
  page,
  context,
  browserName,
  wallet: _wallet,
  consoleErrors,
}) => {
  const { hyperliquid, ticket } = await enable(page)
  // Playwright's routes still answer a context set offline in Chromium, so the fake fails the write as Chromium does offline. WebKit's routes answer too, as seen in runs. Firefox fails it before any route sees it.
  hyperliquid.exchange = () => ({ abort: 'internetdisconnected' })
  const price = ticket.getByRole('textbox', { name: 'Price (USDC)' })
  await price.fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')
  const buy = ticket.getByRole('button', { name: 'Buy / Long BTC' })
  await context.setOffline(true)
  await buy.click()
  const alert = ticket.getByRole('alert')
  await expect(alert).toContainText('Sent, but no answer came back.')
  await expect(alert).toContainText('Asking the venue for this order…')
  const sentOffline = orders(hyperliquid.sent).length
  expect(sentOffline).toBe(SENT_OFFLINE[browserName])

  await context.setOffline(false)
  await expect(alert).toContainText('The venue does not show this order.')
  // WebKit logs an analytics beacon sent while offline as an internal error.
  expect(
    consoleErrors
      .splice(0)
      .filter((error) => !error.includes(hyperliquid.exchangeUrl) && !error.startsWith('Beacon API cannot load')),
  ).toEqual([])
  hyperliquid.exchange = () => resting(8)
  await price.fill('70100')
  await buy.click()
  await expect(ticket.getByRole('status')).toHaveText('Order resting. Resting as order 8')
  expect(
    orders(hyperliquid.sent)
      .slice(sentOffline)
      .map((body) => body.action.orders?.[0]?.p),
  ).toEqual(['70100'])
  expect(consoleErrors.splice(0).filter((error) => !error.includes(hyperliquid.exchangeUrl))).toEqual([])
})

test('an account switch with the ticket open sends nothing for the old account', async ({ page, wallet }) => {
  const { hyperliquid, ticket } = await enable(page)
  await ticket.getByRole('textbox', { name: 'Price (USDC)' }).fill('70000')
  await ticket.getByRole('textbox', { name: 'Size (BTC)' }).fill('0.002')

  await wallet.switchAccount('bob')
  await expect(
    page.getByRole('button', { name: `${ACCOUNTS.bob.slice(0, 6)}…${ACCOUNTS.bob.slice(-4)}`.toLowerCase() }),
  ).toBeVisible()
  await expect(ticket.getByRole('button', { name: 'Enable trading' })).toBeVisible()
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toHaveCount(0)
  await expect(ticket.getByRole('textbox', { name: 'Price (USDC)' })).toHaveValue('')
  await ticket.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit())
  await expectAccessible(page)
  expect(orders(hyperliquid.sent)).toEqual([])

  hyperliquid.exchange = () => ACCEPTED
  await ticket.getByRole('button', { name: 'Enable trading' }).click()
  await expect(ticket.getByRole('button', { name: 'Enable trading' })).toHaveCount(0)
  await expect(ticket.getByRole('button', { name: 'Buy / Long BTC' })).toBeVisible()
  expect(wallet.askedFor('sign').map((sign) => [sign.from, sign.selected])).toEqual([
    ['alice', 'alice'],
    ['bob', 'bob'],
  ])
})

test('a Hyperliquid spot order lists with no cancel, while a perp order keeps its cancel', async ({ page, wallet }) => {
  const hyperliquid = await fakeHyperliquid(page, 'testnet')
  // Info endpoint docs: frontendOpenOrders lists spot orders too, with "@" and the spot pair index as the coin.
  const order = (coin: string, oid: number) => ({
    coin,
    side: 'B',
    limitPx: '20.0',
    sz: '1.0',
    oid,
    timestamp: 1793248070251,
    orderType: 'Limit',
    reduceOnly: false,
    isTrigger: false,
    triggerPx: '0.0',
  })
  hyperliquid.account.frontendOpenOrders = [order('BTC', 11), order('@107', 12)]
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await connectWallet(page, panel(page, 'Order ticket').getByRole('button', { name: 'Connect wallet' }))
  const account = panel(page, 'Account')
  await account.getByRole('radio', { name: 'Orders 2' }).click()
  const row = (coin: string) => account.getByRole('row').filter({ hasText: coin })
  await expect(row('BTC').getByRole('button', { name: 'Cancel', exact: true })).toBeVisible()
  await expect(row('@107')).toBeVisible()
  await expect(row('@107').getByRole('button')).toHaveCount(0)
  expect(wallet.askedFor('sign')).toEqual([])
})

const noAccountAnswer = (route: Route) =>
  (route.request().postDataJSON() as { type: string }).type === 'clearinghouseState'
    ? route.abort('timedout')
    : route.fallback()

test('a failed account read says what it could not read, never what it sent, and Retry reads again', async ({
  page,
  wallet: _wallet,
}) => {
  await fakeHyperliquid(page, 'testnet')
  await page.route('https://api.hyperliquid-testnet.xyz/info', noAccountAnswer)
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await connectWallet(page, panel(page, 'Order ticket').getByRole('button', { name: 'Connect wallet' }))
  const account = panel(page, 'Account')
  await expect(account.getByRole('alert')).toHaveText('Could not read the account. The venue did not answer. Retry')
  await expect(account.getByText(/sent/)).toHaveCount(0)
  await expectAccessible(page)
  await page.unroute('https://api.hyperliquid-testnet.xyz/info', noAccountAnswer)
  await account.getByRole('button', { name: 'Retry' }).click()
  await expect(account.getByText('No account on this venue yet. Deposit to start.')).toBeVisible()
  await expect(account.getByRole('alert')).toHaveCount(0)
})

const noStepsAnswer = (route: Route) =>
  (route.request().postDataJSON() as { type: string }).type === 'extraAgents'
    ? route.abort('timedout')
    : route.fallback()

test('setup steps that cannot be read say so, and Retry reads them again', async ({ page, wallet: _wallet }) => {
  await fakeHyperliquid(page, 'testnet')
  await page.route('https://api.hyperliquid-testnet.xyz/info', noStepsAnswer)
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await connectWallet(page, ticket.getByRole('button', { name: 'Connect wallet' }))
  await expect(ticket.getByRole('alert')).toHaveText('Could not read the setup steps. The venue did not answer. Retry')
  await expect(ticket.getByText('Checking the venue…')).toHaveCount(0)
  await expect(ticket.getByRole('button', { name: 'Enable trading' })).toBeDisabled()
  await expectAccessible(page)
  await page.unroute('https://api.hyperliquid-testnet.xyz/info', noStepsAnswer)
  await ticket.getByRole('button', { name: 'Retry' }).click()
  await expect(ticket.getByText('Approve a trading key')).toBeVisible()
  await expect(ticket.getByRole('button', { name: 'Enable trading' })).toBeEnabled()
  await expect(ticket.getByRole('alert')).toHaveCount(0)
})
