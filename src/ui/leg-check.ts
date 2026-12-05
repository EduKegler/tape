import { parsePx } from '@tape/core/fixed'
import type { MarketSpec } from '@tape/core/market'
import { checkPrice } from '@tape/trade/intent'
import { checkStopLoss } from '@tape/trade/position'
import { checkProtect } from '@tape/trade/protect'
import type { ExitWish } from '@tape/trade/protect'
import type { OrderExit, Position } from '@tape/trade/types'
import { plainPrice } from './manage'
import type { Touch } from './manage'

type Leg = OrderExit['kind']

export function legCheck(
  ctx: { readonly spec: MarketSpec; readonly position: Position },
  touch: Touch | null,
  leg: Leg,
  text: string,
) {
  if (!text) return { error: undefined, warning: undefined }
  const error = checkPrice(ctx.spec, text)
  if (error) return { error, warning: undefined }
  const px = parsePx(text, ctx.spec.scale)
  const wish: ExitWish = { kind: 'set', px }
  const keep: ExitWish = { kind: 'keep' }
  const book = touch
    ? {
        bid: parsePx(plainPrice(ctx.spec, touch.bid), ctx.spec.scale),
        ask: parsePx(plainPrice(ctx.spec, touch.ask), ctx.spec.scale),
      }
    : { bid: null, ask: null }
  const errors = checkProtect(ctx.position.side, book, {
    takeProfit: leg === 'tp' ? wish : keep,
    stopLoss: leg === 'sl' ? wish : keep,
  })
  const direction = leg === 'tp' ? errors.takeProfit : errors.stopLoss
  return {
    error: direction,
    warning: !direction && leg === 'sl' ? checkStopLoss(ctx.position, px, ctx.spec.scale.px) : undefined,
  }
}
