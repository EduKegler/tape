import { z } from 'zod'
import { keysOf } from '@tape/core/record'
import { TRADING } from '@tape/trade'

export const WALLET = /^0x[0-9a-fA-F]{40}$/
export const DYDX_ADDRESS = /^dydx1[0-9a-z]{38}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const VENUES = keysOf(TRADING)

/** V8's `Date.parse` reads 2026-02-30 as March 2 and 2026-13-01 as no time at all, so the shape alone is not a day. */
const isDay = (day: string) => {
  const midnight = Date.parse(`${day}T00:00:00Z`)
  return Number.isFinite(midnight) && new Date(midnight).toISOString().slice(0, 10) === day
}
const day = z.string().regex(DAY).refine(isDay).optional().catch(undefined)

export const historySearch = z
  .object({
    address: z.string().regex(WALLET).optional().catch(undefined),
    dydx: z.string().regex(DYDX_ADDRESS).optional().catch(undefined),
    venue: z
      .enum(['all', ...VENUES])
      .default('all')
      .catch('all'),
    market: z.string().min(1).optional().catch(undefined),
    from: day,
    to: day,
    kind: z.enum(['all', 'fills', 'funding']).default('all').catch('all'),
    totals: z.enum(['venue', 'month']).default('venue').catch('venue'),
  })
  .transform((search) => (search.from && search.to && search.from > search.to ? { ...search, to: undefined } : search))

export type HistorySearch = z.infer<typeof historySearch>
