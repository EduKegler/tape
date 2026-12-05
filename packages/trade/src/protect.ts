import { formatPx, parseQty, wireDecimal } from '@tape/core/fixed'
import type { Px, Scale } from '@tape/core/fixed'
import type { MarketSpec } from '@tape/core/market'
import { checkExits, newClientId } from './intent'
import type { Capabilities, ExitEdit, OpenOrder, OrderExit, OrderRef, Position, ProtectIntent } from './types'

export const EXIT_NAMES = { tp: 'take profit', sl: 'stop loss' } as const

export const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** A price in a protect note, grouped and with no trailing zeros, such as "80,000" or "95,000.5". */
export function notePrice(px: Px, scale: Scale): string {
  return formatPx(px, scale, wireDecimal(px, scale.px).split('.')[1]?.length ?? 0)
}

/** What a protect did, such as "Take profit at 95,000, stop loss removed". */
export const exitDetail = (notes: readonly string[]) => capitalized(notes.join(', ')) || 'Nothing to change'

/** What the trader asks of one kind of exit. */
export type ExitWish =
  { readonly kind: 'keep' } | { readonly kind: 'remove' } | { readonly kind: 'set'; readonly px: Px }

/**
 * The legs of one kind that stand for the position: those for the whole position where the venue
 * keeps such legs, else every reduce-only leg of that kind on the market.
 */
export function positionLegs(
  orders: readonly OpenOrder[],
  symbol: string,
  kind: OrderExit['kind'],
  caps: Pick<Capabilities, 'wholeExits'>,
): readonly OrderRef[] {
  return orders
    .filter((order) => order.symbol === symbol && order.exit?.kind === kind && order.exit.whole === caps.wholeExits)
    .map((order) => order.ref)
}

/** How many resting legs of one kind carry a size of their own, rather than closing the whole position. */
export const sizedLegs = (orders: readonly OpenOrder[], symbol: string, kind: OrderExit['kind']) =>
  orders.filter(
    (order) => order.symbol === symbol && order.exit?.kind === kind && !order.exit.whole && order.px !== null,
  ).length

function editOf(wish: ExitWish, legs: readonly OrderRef[]): ExitEdit {
  if (wish.kind === 'set') return { kind: 'set', px: wish.px, clientId: newClientId(), legs }
  return wish.kind === 'remove' && legs.length > 0 ? { kind: 'remove', legs } : { kind: 'keep' }
}

export function protectIntent(
  spec: MarketSpec,
  position: Position,
  orders: readonly OpenOrder[],
  caps: Pick<Capabilities, 'wholeExits'>,
  wishes: { readonly takeProfit: ExitWish; readonly stopLoss: ExitWish },
): ProtectIntent {
  const legs = (kind: OrderExit['kind']) => positionLegs(orders, spec.venueSymbol, kind, caps)
  return {
    spec,
    position: position.side,
    size: parseQty(position.size, spec.scale),
    takeProfit: editOf(wishes.takeProfit, legs('tp')),
    stopLoss: editOf(wishes.stopLoss, legs('sl')),
  }
}

/** Moves one resting take profit or stop loss to `px` at its own size, and leaves every other leg as it is. */
export function moveLegIntent(
  spec: MarketSpec,
  position: Position,
  leg: Pick<OpenOrder, 'ref' | 'size'> & { readonly exit: OrderExit },
  px: Px,
): ProtectIntent {
  const edit: ExitEdit = {
    kind: 'set',
    px,
    clientId: newClientId(),
    legs: [leg.ref],
    ...(leg.exit.whole ? {} : { size: parseQty(leg.size, spec.scale) }),
  }
  return {
    spec,
    position: position.side,
    size: parseQty(position.size, spec.scale),
    takeProfit: leg.exit.kind === 'tp' ? edit : { kind: 'keep' },
    stopLoss: leg.exit.kind === 'sl' ? edit : { kind: 'keep' },
  }
}

/** A take profit beyond the far touch and a stop loss short of the near one, as on an order that opened the position. */
export function checkProtect(
  position: Position['side'],
  book: { readonly bid: Px | null; readonly ask: Px | null },
  wishes: { readonly takeProfit: ExitWish; readonly stopLoss: ExitWish },
): { readonly takeProfit?: string; readonly stopLoss?: string } {
  const errors = checkExits(
    position === 'long' ? 'buy' : 'sell',
    { px: null, ...book },
    {
      takeProfits: wishes.takeProfit.kind === 'set' ? [wishes.takeProfit.px] : [],
      stopLoss: wishes.stopLoss.kind === 'set' ? wishes.stopLoss.px : null,
    },
  )
  return {
    ...(errors.takeProfit1 ? { takeProfit: errors.takeProfit1 } : {}),
    ...(errors.stopLoss ? { stopLoss: errors.stopLoss } : {}),
  }
}
