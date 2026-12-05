import { notional, parsePx, parseQty, toDisplayFloat, toQty } from '@tape/core/fixed'
import type { MarketSpec } from '@tape/core/market'
import { buildScale, checkSize } from '@tape/trade/intent'
import type { Slice } from '@tape/trade/scale-order'
import type { Entry } from '@tape/trade/liquidation'
import type { Side } from '@tape/trade/types'

export type Kind = 'limit' | 'market' | 'scale' | 'trailing'

type Preview = Entry & { readonly notional: bigint }

export function scaleLegs(
  spec: MarketSpec,
  kind: Kind,
  side: Side,
  values: Omit<Parameters<typeof buildScale>[1], 'side'>,
  most: number,
): readonly Slice[] | null {
  if (kind !== 'scale') return null
  const scale = buildScale(spec, { ...values, side }, most)
  return scale.ok ? scale.legs : null
}

export function singleEntry(spec: MarketSpec, side: Side, px: string, size: string): Preview | null {
  if (!px || !size || checkSize(spec, size)) return null
  try {
    return {
      side,
      px: Number(px),
      size: Number(size),
      notional: notional(parsePx(px, spec.scale), parseQty(size, spec.scale)),
    }
  } catch {
    return null
  }
}

export function averageEntry(spec: MarketSpec, side: Side, legs: readonly Slice[]): Preview {
  const total = legs.reduce((sum, leg) => sum + notional(leg.px, leg.size), 0n)
  const size = toDisplayFloat(toQty(legs.reduce((sum, leg) => sum + leg.size, 0)), spec.scale.qty)
  return { side, size, px: Number(total) / 10 ** (spec.scale.px + spec.scale.qty) / size, notional: total }
}
