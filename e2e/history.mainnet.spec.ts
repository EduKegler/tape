import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, expectAccessible, panel, test } from './fixtures'
import { ZOOMED_IN, boxCut, cutText, sideways } from './reflow'

type Venue = 'hyperliquid' | 'dydx' | 'orderly'
interface Recording {
  readonly address: string
  readonly exchanges: readonly { url: string; body: { type: string } | null; response: unknown }[]
}

const recorded = (venue: Venue) =>
  JSON.parse(
    readFileSync(new URL(`../packages/trade/src/__fixtures__/history.${venue}.json`, import.meta.url), 'utf8'),
  ) as Recording
const HISTORY = { hyperliquid: recorded('hyperliquid'), dydx: recorded('dydx'), orderly: recorded('orderly') }
const HOSTS: Record<Venue, string> = {
  hyperliquid: 'https://api.hyperliquid.xyz/**',
  dydx: 'https://indexer.dydx.trade/**',
  orderly: 'https://api.orderly.org/**',
}

async function openHistory(page: Page, { timeout = [], period = '' }: { timeout?: Venue[]; period?: string }) {
  const later = new Map<string, unknown>()
  const timedOut = new Set(timeout)
  for (const venue of Object.keys(HOSTS) as Venue[])
    await page.route(HOSTS[venue], async (route) => {
      if (timedOut.has(venue)) return route.abort('timedout')
      const request = route.request()
      const type = (request.postDataJSON() as { type?: string } | null)?.type ?? null
      const hit = HISTORY[venue].exchanges.find(
        (exchange) => exchange.url === request.url() && (exchange.body?.type ?? null) === type,
      )
      if (!hit) return route.fallback()
      const response = later.get(`${venue} ${type}`) ?? hit.response
      return route.fulfill({ json: response, headers: { 'access-control-allow-origin': '*' } })
    })
  await page.goto(`/history?address=${HISTORY.hyperliquid.address}&dydx=${HISTORY.dydx.address}${period}`)
  return {
    answerLater: (venue: Venue, type: string, response: unknown) => later.set(`${venue} ${type}`, response),
    answerAgain: (venue: Venue) => timedOut.delete(venue),
  }
}

const recordedFills = () =>
  HISTORY.hyperliquid.exchanges.find((exchange) => exchange.body?.type === 'userFillsByTime')!.response as Record<
    string,
    unknown
  >[]

const totals = (page: Page) => panel(page, 'Totals')
const rows = (page: Page) => panel(page, 'Fills and funding')

test('a venue that does not answer reads as a failed read, and the totals say they leave it out', async ({ page }) => {
  await openHistory(page, { timeout: ['hyperliquid'] })
  const venue = panel(page, 'Accounts').locator('[data-history-venue="hyperliquid"]')
  await expect(venue.getByRole('alert')).toHaveText(
    'Could not read Hyperliquid history. The venue did not answer. Retry',
  )
  await expect(totals(page).getByText('Could not read Hyperliquid. These totals leave it out.')).toBeVisible()
  await expect(totals(page).getByRole('row', { name: /^dYdX / })).toBeVisible()
  await expect(page.getByText('Nothing was sent')).toHaveCount(0)
  await expectAccessible(page)
})

test('when no venue answers, neither the totals nor the rows read as an empty period', async ({ page }) => {
  await openHistory(page, { timeout: ['hyperliquid', 'dydx', 'orderly'] })
  await expect(panel(page, 'Accounts').getByRole('alert')).toHaveCount(3)
  await expect(
    totals(page).getByText('No totals to show. Hyperliquid, dYdX, and Orderly could not be read.'),
  ).toBeVisible()
  await expect(rows(page).getByText('Nothing to show. Hyperliquid, dYdX, and Orderly could not be read.')).toBeVisible()
  await expect(page.getByText(/in this period/)).toHaveCount(0)
  await expectAccessible(page)
})

test('a period with nothing in it says so, with no read failure beside it', async ({ page }) => {
  await openHistory(page, { period: '&from=2020-01-01&to=2020-01-31' })
  await expect(panel(page, 'Accounts').getByText('24 fills · 112 funding payments')).toBeVisible()
  await expect(totals(page).getByText('Nothing in this period.')).toBeVisible()
  await expect(rows(page).getByText('No fills or funding in this period.')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('History read again from the header shows a fill made after the first read, on screen and in the CSV', async ({
  page,
}) => {
  const fills = recordedFills()
  const last = fills.at(-1)!
  const close = {
    ...last,
    px: '94.112',
    sz: '0.7',
    side: 'A',
    time: Number(last.time) + 60_000,
    startPosition: '0.7',
    dir: 'Close Long',
    closedPnl: '1.234',
    tid: 900000000000001,
    oid: 900000000001,
    cloid: undefined,
  }
  const history = await openHistory(page, {})
  const hyperliquid = panel(page, 'Accounts').locator('[data-history-venue="hyperliquid"]')
  await expect(hyperliquid.getByText(`${fills.length} fills`, { exact: false })).toBeVisible()
  await expect(totals(page).getByText(/^Read \d{2}:\d{2}:\d{2} UTC$/)).toBeVisible()

  await page.getByRole('link', { name: 'Back to trading' }).click()
  await expect(panel(page, 'Order book').getByText(/^Spread .* bps$/)).toBeVisible()
  history.answerLater('hyperliquid', 'userFillsByTime', [...fills, close])
  await page.getByRole('banner').getByRole('link', { name: 'History' }).click()

  await expect(hyperliquid.getByText(`${fills.length + 1} fills`, { exact: false })).toBeVisible()
  const fill = rows(page).getByRole('row').filter({ hasText: '94.112' })
  await expect(fill).toContainText('2026-10-30 02:06:16')
  await expect(fill).toContainText('Sell')
  const read = await totals(page)
    .getByText(/^Read /)
    .textContent()
  const stamp = read!.slice(5, 13).replaceAll(':', '')

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    rows(page).getByRole('button', { name: 'Export CSV' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(new RegExp(`-read-\\d{8}T${stamp}Z\\.csv$`))
  const csv = readFileSync(await download.path(), 'utf8')
  const [header] = csv.split('\r\n')
  // The column contract in docs/history-csv.md.
  expect(header).toBe(
    'time_utc,timestamp_ms,venue,network,account,type,market,side,size,price,notional,fee,asset,realized_pnl,realized_pnl_source,funding,funding_rate,liquidation,venue_id',
  )
  expect(csv).toContain(',sell,0.7,94.112,65.8784,0.130708,USDC,1.234,venue,,,false,900000000000001')
})

test('the CSV holds only what the filters show', async ({ page }) => {
  await openHistory(page, {})
  await expect(
    panel(page, 'Accounts')
      .locator('[data-history-venue="hyperliquid"]')
      .getByText(`${recordedFills().length} fills`, { exact: false }),
  ).toBeVisible()
  await page.getByRole('radiogroup', { name: 'Venue' }).getByRole('radio', { name: 'Hyperliquid' }).click()
  await page.getByRole('radiogroup', { name: 'Type' }).getByRole('radio', { name: 'Fills' }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    rows(page).getByRole('button', { name: 'Export CSV' }).click(),
  ])
  const [, ...lines] = readFileSync(await download.path(), 'utf8').split('\r\n')
  const cells = lines.map((line) => line.split(','))
  expect(new Set(cells.map((cell) => cell[2]))).toEqual(new Set(['hyperliquid']))
  expect(new Set(cells.map((cell) => cell[5]))).toEqual(new Set(['fill']))
  expect(lines).toHaveLength(recordedFills().length)
})

test('a read again that fails leaves that venue out of the totals instead of showing its earlier read as current', async ({
  page,
}) => {
  await openHistory(page, {})
  const hyperliquid = panel(page, 'Accounts').locator('[data-history-venue="hyperliquid"]')
  await expect(hyperliquid.getByText(`${recordedFills().length} fills`, { exact: false })).toBeVisible()

  await page.getByRole('link', { name: 'Back to trading' }).click()
  await expect(panel(page, 'Order book').getByText(/^Spread .* bps$/)).toBeVisible()
  await page.route(HOSTS.hyperliquid, (route) => route.abort('timedout'))
  await page.getByRole('banner').getByRole('link', { name: 'History' }).click()

  await expect(hyperliquid.getByRole('alert')).toHaveText(
    'Could not read Hyperliquid history. The venue did not answer. Retry',
  )
  await expect(totals(page).getByText('Could not read Hyperliquid. These totals leave it out.')).toBeVisible()
  await expect(totals(page).getByRole('row', { name: /^Hyperliquid / })).toHaveCount(0)
})

const rowCount = (page: Page) => rows(page).getByRole('table', { name: 'Fills and funding' })

test('a day that does not exist in the link is dropped, and the rows show every day', async ({ page }) => {
  await openHistory(page, { period: '&venue=dydx&from=2026-02-30' })
  await expect(rowCount(page)).toHaveAttribute('aria-rowcount', '137')
  await expect(rows(page).getByRole('textbox', { name: 'From' })).toHaveValue('')
})

test('with no address to read, the page asks for one instead of calling the period empty', async ({ page }) => {
  await page.goto('/history')
  await expect(totals(page).getByText('Connect a wallet or paste an address.')).toBeVisible()
  await expect(rows(page).getByText('Connect a wallet or paste an address.')).toBeVisible()
  await expect(page.getByText(/in this period/)).toHaveCount(0)
})

test('a market the list does not hold stays shown as the filter', async ({ page }) => {
  await openHistory(page, { period: '&market=NOPE' })
  await expect(rows(page).getByRole('combobox', { name: 'Market' })).toHaveValue('NOPE')
})

test('a new address clears the market filter', async ({ page }) => {
  await openHistory(page, { period: '&venue=dydx&market=ETH-USD' })
  await expect(rowCount(page)).toHaveAttribute('aria-rowcount', '71')
  await page.getByRole('textbox', { name: 'dYdX address' }).fill(HISTORY.dydx.address)
  await page.getByRole('button', { name: 'Read history' }).click()
  await expect(page).not.toHaveURL(/market=/)
  await expect(rows(page).getByRole('combobox', { name: 'Market' })).toHaveValue('')
})

test('an address in the wrong shape says what shape it needs', async ({ page }) => {
  await page.goto('/history')
  const wallet = page.getByRole('textbox', { name: 'Wallet, for Hyperliquid and Orderly' })
  const dydx = page.getByRole('textbox', { name: 'dYdX address' })
  const read = page.getByRole('button', { name: 'Read history' })
  await expect(page.locator('form').filter({ has: wallet }).locator('[aria-live="polite"]')).toHaveCount(2)

  await wallet.focus()
  await wallet.blur()
  await wallet.fill('abc')
  await expect(wallet).toHaveAttribute('aria-invalid', 'true')
  await expect(read).toBeDisabled()
  await expect(wallet).toHaveAccessibleDescription('')
  await wallet.blur()
  await expect(wallet).toHaveAccessibleDescription('0x followed by 40 hex characters.')
  await expectAccessible(page)
  await wallet.fill(HISTORY.hyperliquid.address)
  await expect(wallet).toHaveAccessibleDescription('')
  await expect(read).toBeEnabled()

  await dydx.fill('dydx1abc')
  await expect(dydx).toHaveAttribute('aria-invalid', 'true')
  await expect(dydx).toHaveAccessibleDescription('dydx1 followed by 38 lowercase letters and digits.')
  await expect(read).toBeDisabled()
  await dydx.fill(HISTORY.dydx.address)
  await expect(dydx).toHaveAccessibleDescription('')
  await expect(read).toBeEnabled()
})

const radio = (page: Page, group: string, name: string) =>
  rows(page).getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true })
const market = (page: Page) => rows(page).getByRole('combobox', { name: 'Market' })
const period = (page: Page) => rows(page).getByRole('group', { name: 'Period' })
const day = (page: Page, name: 'From' | 'To') => rows(page).getByRole('textbox', { name })

test('the venue and type filters narrow the rows to what they name', async ({ page }) => {
  await openHistory(page, {})
  await radio(page, 'Venue', 'dYdX').click()
  await expect(rowCount(page)).toHaveAttribute('aria-rowcount', '137')
  await expect(market(page).locator('option')).toHaveText(['All markets', 'BTC-USD', 'ETH-USD'])
  await radio(page, 'Type', 'Fills').click()
  await expect(rowCount(page)).toHaveAttribute('aria-rowcount', '25')
  await radio(page, 'Type', 'Funding').click()
  await expect(rowCount(page)).toHaveAttribute('aria-rowcount', '113')
  await radio(page, 'Type', 'All').click()
  await expect(rowCount(page)).toHaveAttribute('aria-rowcount', '137')
})

test('a market narrows the rows, and another venue lets it go', async ({ page }) => {
  await openHistory(page, { period: '&venue=dydx' })
  await expect(rowCount(page)).toHaveAttribute('aria-rowcount', '137')
  await market(page).selectOption('ETH-USD')
  await expect(rowCount(page)).toHaveAttribute('aria-rowcount', '71')
  await expect(page).toHaveURL(/market=ETH-USD/)
  await radio(page, 'Venue', 'All').click()
  await expect(page).not.toHaveURL(/market=/)
})

test('each preset sets the period it names, counted from today', async ({ page }) => {
  await openHistory(page, {})
  await expect(rowCount(page)).not.toHaveAttribute('aria-rowcount', '1')
  const preset = (name: string) => period(page).getByRole('button', { name, exact: true })

  await preset('2025').click()
  await expect(preset('2025')).toHaveAttribute('aria-pressed', 'true')
  await expect(day(page, 'From')).toHaveValue('2025-01-01')
  await expect(day(page, 'To')).toHaveValue('2025-12-31')
  await expect(totals(page).getByText('Nothing in this period.')).toBeVisible()
  await expect(rows(page).getByText('No fills or funding in this period.')).toBeVisible()

  await preset('30d').click()
  await expect(day(page, 'From')).toHaveValue('2026-09-30')
  await expect(day(page, 'To')).toHaveValue('')
  await preset('90d').click()
  await expect(day(page, 'From')).toHaveValue('2026-08-01')
  await preset('YTD').click()
  await expect(day(page, 'From')).toHaveValue('2026-01-01')

  await preset('All').click()
  await expect(preset('All')).toHaveAttribute('aria-pressed', 'true')
  await expect(day(page, 'From')).toHaveValue('')
  await expect(day(page, 'To')).toHaveValue('')
})

test('typed days narrow the rows, and an end before the start lets the start go', async ({ page }) => {
  await openHistory(page, { period: '&venue=dydx' })
  await expect(rowCount(page)).toHaveAttribute('aria-rowcount', '137')
  await day(page, 'From').focus()
  await day(page, 'From').fill('2026-02-10')
  await day(page, 'To').focus()
  await day(page, 'To').fill('2026-02-10')
  await expect(rowCount(page)).toHaveAttribute('aria-rowcount', '54')
  await day(page, 'To').fill('2026-02-09')
  await expect(day(page, 'To')).toHaveValue('2026-02-09')
  await expect(day(page, 'From')).toHaveValue('')
})

test('totals by month group the period by its UTC month', async ({ page }) => {
  await openHistory(page, { period: '&venue=dydx' })
  await totals(page).getByRole('radiogroup', { name: 'Totals by' }).getByRole('radio', { name: 'By month' }).click()
  await expect(totals(page).getByRole('columnheader', { name: 'Month' })).toBeVisible()
  await expect(totals(page).getByRole('row', { name: /^2026-02 / })).toBeVisible()
})

test('Refresh in the totals reads every venue again', async ({ page }) => {
  const fills = recordedFills()
  const history = await openHistory(page, {})
  const hyperliquid = panel(page, 'Accounts').locator('[data-history-venue="hyperliquid"]')
  await expect(hyperliquid.getByText(`${fills.length} fills`, { exact: false })).toBeVisible()
  history.answerLater('hyperliquid', 'userFillsByTime', [
    ...fills,
    { ...fills.at(-1)!, time: Number(fills.at(-1)!.time) + 60_000, tid: 900000000000001 },
  ])
  await totals(page).getByRole('button', { name: 'Refresh' }).click()
  await expect(hyperliquid.getByText(`${fills.length + 1} fills`, { exact: false })).toBeVisible()
})

test('Retry reads a venue that did not answer, once it answers', async ({ page }) => {
  const history = await openHistory(page, { timeout: ['hyperliquid'] })
  const hyperliquid = panel(page, 'Accounts').locator('[data-history-venue="hyperliquid"]')
  await expect(hyperliquid.getByRole('alert')).toHaveText(
    'Could not read Hyperliquid history. The venue did not answer. Retry',
  )
  history.answerAgain('hyperliquid')
  await hyperliquid.getByRole('button', { name: 'Retry' }).click()
  await expect(hyperliquid.getByText(`${recordedFills().length} fills`, { exact: false })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('the CSV of one day holds that day, under the documented columns', async ({ page }) => {
  await openHistory(page, { period: '&venue=dydx&kind=fills&from=2026-02-10&to=2026-02-10' })
  await expect(rowCount(page)).toHaveAttribute('aria-rowcount', '6')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    rows(page).getByRole('button', { name: 'Export CSV' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^tape-history-mainnet-2026-02-10-2026-02-10-read-\d{8}T\d{6}Z\.csv$/)
  const [header, ...lines] = readFileSync(await download.path(), 'utf8').split('\r\n')
  expect(header).toBe(
    'time_utc,timestamp_ms,venue,network,account,type,market,side,size,price,notional,fee,asset,realized_pnl,realized_pnl_source,funding,funding_rate,liquidation,venue_id',
  )
  expect(lines).toHaveLength(5)
  for (const line of lines) {
    expect(line).toContain(',dydx,mainnet,')
    expect(line).toContain(',fill,')
  }
})

test('at 320 px the period fields and the totals bar are whole', async ({ page }) => {
  await page.setViewportSize(ZOOMED_IN)
  await openHistory(page, {})
  await expect(totals(page).getByRole('button', { name: 'Refresh' })).toBeVisible()
  expect(await sideways(page)).toBe(0)
  expect(await boxCut(page.getByRole('group', { name: 'Period' }).getByLabel('To'))).toBe(false)
  expect(await cutText(totals(page).locator('header'))).toEqual([])
})
