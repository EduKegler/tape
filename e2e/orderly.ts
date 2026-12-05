import type { Page, Route } from '@playwright/test'
import type { Network } from '@tape/core/ids'
import { recordedWrite } from '@tape/trade/fixtures'

const API: Record<Network, string> = { mainnet: 'https://api.orderly.org', testnet: 'https://testnet-api.orderly.org' }

interface OrderlyWrite {
  readonly method: string
  /** The path with its query, as a DELETE names its order there. */
  readonly path: string
  readonly body: Readonly<Record<string, unknown>> | null
}

/** Orderly's replies from its API docs, for an address it has never registered. */
const ok = (data: unknown) => ({ success: true, data, timestamp: 0 })
const EMPTY: Record<string, unknown> = {
  '/v1/positions': ok({ total_collateral_value: 0, free_collateral: 0, rows: [] }),
  '/v1/orders': ok({ rows: [] }),
  '/v1/algo/orders': ok({ rows: [] }),
  '/v1/trades': ok({ rows: [] }),
}

/** Orderly testnet's recorded replies while a fresh wallet registered, added a key and was read back. */
const [UNREGISTERED, NONCE, REGISTER, KEY_ADDED] = recordedWrite('orderly', 'enable').exchanges.map(
  (exchange) => exchange.response,
)
const REGISTERED = recordedWrite('orderly', 'stepsDone').exchanges[0]!.response
const SETUP_WRITES: Record<string, unknown> = { '/v1/register_account': REGISTER, '/v1/orderly_key': KEY_ADDED }

/** Orderly testnet's recorded account read in case `name`, by the path each of its reads asked. */
export const recordedAccount = (name: string): Record<string, unknown> =>
  Object.fromEntries(
    recordedWrite('orderly', name).exchanges.map((exchange) => [new URL(exchange.url).pathname, exchange.response]),
  )

/** Orderly testnet's recorded answer to the last request of the write in case `name`. */
export const recordedReply = (name: string) => recordedWrite('orderly', name).exchanges.at(-1)!.response

/** The order book's best levels, from the first PERP_BTC_USDC orderbook frame of the replayed `orderly.ws.jsonl`. */
const TOUCH = { bids: [{ price: 79800.1, quantity: 0.01 }], asks: [{ price: 79800.2, quantity: 0.25115 }] }

const isSetup = (write: OrderlyWrite) => write.path in SETUP_WRITES

/** Orderly's writes, without the account setup that comes before them. */
export const trades = (sent: readonly OrderlyWrite[]) => sent.filter((write) => !isSetup(write))

export async function fakeOrderly(page: Page, network: Network) {
  const sent: OrderlyWrite[] = []
  const registered = { value: false }
  const nonce = (NONCE as { data: { registration_nonce: string } }).data.registration_nonce
  const venue = {
    sent,
    nonce,
    registered,
    /** Answers each GET of the account by its path. */
    account: { ...EMPTY },
    /** Answers a write that is not account setup. Undefined leaves it unanswered, which the test catches. */
    answer: (write: OrderlyWrite): unknown => (write.method === 'POST' ? ok({ order_id: 5 }) : undefined),
  }
  const reply = (route: Route, json: unknown) =>
    route.fulfill({ json, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
  await page.route(`${API[network]}/v1/**`, (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    if (request.method() === 'OPTIONS') return reply(route, {})
    if (path === '/v1/public/query') return reply(route, ok(TOUCH))
    if (request.method() !== 'GET') {
      const write = {
        method: request.method(),
        path: `${path}${url.search}`,
        body: request.postData() ? (request.postDataJSON() as Record<string, unknown>) : null,
      }
      sent.push(write)
      if (path === '/v1/register_account') registered.value = true
      if (isSetup(write)) return reply(route, SETUP_WRITES[path])
      const answer = venue.answer(write)
      return answer === undefined ? route.fallback() : reply(route, answer)
    }
    if (path === '/v1/get_account') return reply(route, registered.value ? REGISTERED : UNREGISTERED)
    if (path === '/v1/registration_nonce') return reply(route, NONCE)
    if (path in venue.account) return reply(route, venue.account[path])
    return route.fallback()
  })
  return venue
}
