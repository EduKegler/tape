import type { MarketSpec } from '@tape/core/market'
import { checkSize, closeIntent } from './intent'
import type { CloseExit } from './intent'
import { TradeFailure, sentOrders } from './types'
import type { CloseRow, CommandOutcome, OrderIntent, Position } from './types'

export type CloseScope = 'all' | 'profit' | 'loss'

const IN_SCOPE: Record<CloseScope, (pnl: number) => boolean> = {
  all: () => true,
  profit: (pnl) => pnl > 0,
  loss: (pnl) => pnl < 0,
}

/** A position a close-all could not send, with the words that say why. */
export type Skipped = { readonly position: Position; readonly reason: string }

/**
 * One reduce-only order for each position in scope, for its whole size. `skipped` holds the
 * positions Tape has no market for, or whose size is off the market's step, each with its reason.
 */
export function closeIntents(
  positions: readonly Position[],
  specOf: (symbol: string) => MarketSpec | undefined,
  scope: CloseScope,
  exit: CloseExit,
): { readonly intents: readonly OrderIntent[]; readonly skipped: readonly Skipped[] } {
  const intents: OrderIntent[] = []
  const skipped: Skipped[] = []
  for (const position of positions.filter((held) => IN_SCOPE[scope](Number(held.unrealizedPnl)))) {
    const spec = specOf(position.symbol)
    if (!spec) {
      skipped.push({ position, reason: 'Tape does not list this market' })
      continue
    }
    const intent = closeIntent(spec, position, exit)
    if (intent) intents.push(intent)
    else
      skipped.push({
        position,
        reason: checkSize(spec, position.size.replace(/^-/, '')) ?? 'Size is off the market step',
      })
  }
  return { intents, skipped }
}

/**
 * Sends every close at once and reports each on its own, since one can be refused while the others
 * fill. Throws only when every close failed and none of them may have reached the venue.
 */
export async function closeEach(
  intents: readonly OrderIntent[],
  place: (intent: OrderIntent) => Promise<CommandOutcome>,
): Promise<CommandOutcome> {
  if (intents.length === 0) return { kind: 'done', detail: 'Nothing to close' }
  const failures: TradeFailure[] = []
  const rows = await Promise.all(
    intents.map(async (intent): Promise<CloseRow> => {
      const row = { symbol: intent.spec.venueSymbol, sent: sentOrders({ kind: 'place', intent })! }
      try {
        return { ...row, outcome: await place(intent) }
      } catch (error) {
        if (!(error instanceof TradeFailure)) throw error
        failures.push(error)
        return { ...row, error: error.error }
      }
    }),
  )
  const [failure] = failures
  if (failure && failures.length === rows.length && failures.every((each) => each.error.kind !== 'unknown-outcome'))
    throw failure
  return { kind: 'closed', rows, detail: `${rows.length - failures.length} of ${rows.length} close orders placed` }
}
