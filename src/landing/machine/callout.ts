import { isInside } from './geometry'
import type { Box, Point } from './geometry'
import { random } from './random'
import type { Bar, SeenBar } from './reel'
import type { Layout } from './script'

const HOLD_MS = 4600
/** Starts on the accent ring, then goes around. */
const ORDER = [1, 0, 3, 2] as const

/** The parts of the first screen a named bar must keep clear of, measured from the layer's corner. */
export interface Clearing {
  readonly callout: Box
  /** Where the rings are while their bars are named. */
  readonly rings: Box
  readonly title: Box
  readonly lights: Box
}

interface Choice {
  readonly seen: readonly SeenBar[]
  readonly layout: Layout
  readonly clearing: Clearing
  readonly shift: number
  readonly lit: number | null
  readonly now: number
  readonly usdOf: (bar: Bar) => number
  readonly midOf: (index: number) => number | null
}

function isClear(bar: Bar, { layout, clearing, shift, midOf }: Choice): boolean {
  const { callout, rings, title, lights } = clearing
  const at: Point = { x: bar.x, y: bar.y - shift }
  const rule = layout.narrow ? callout.y + callout.height : callout.y
  const mid = midOf(bar.index)
  return (
    bar.inside
    && mid !== null
    && Math.abs(bar.price + 0.5 - mid) > 1.5
    && at.x > callout.x + 30
    && at.x < layout.wide * 0.92
    && at.y > rule + 14
    && at.y < rings.y + rings.height * 0.62
    && !isInside(title, at, 6)
    && !isInside(lights, at, layout.narrow ? 22 : 4)
    && (layout.narrow || !isInside(callout, at, 16))
  )
}

const isSame = (left: Bar, right: Bar) => left.index === right.index && left.price === right.price

export function createChooser() {
  let turn = 0
  let until = 0
  return {
    hold(now: number) {
      until = now + HOLD_MS
    },
    letGo() {
      until = 0
    },
    /** Names one bar that can really be seen, keeps it for a while, then moves on to another venue. */
    next(current: Bar | null, choice: Choice): Bar | null {
      const { seen, layout, clearing, lit, now, usdOf } = choice
      const fits = seen.filter(
        (bar) =>
          (lit === null || bar.index === lit)
          && bar.pixels > (lit === null ? 3 : 1)
          && usdOf(bar) >= (lit === null ? 5000 : 500)
          && isClear(bar, choice),
      )
      const kept = current && fits.some((bar) => isSame(bar, current)) ? current : null
      if (kept && now < until) return kept
      // Big bars near the callout win: the line stays short and crosses little.
      const score = (bar: SeenBar) =>
        bar.height ** 2
        * Math.min(1, bar.pixels / 30)
        * Math.exp(-Math.max(0, bar.y - clearing.callout.y) / (layout.held * 0.3))
        * Math.exp(-bar.x / (layout.wide * 0.4))
      const inTurn = lit === null ? ORDER.map((_, step) => ORDER[(turn + step) % ORDER.length]) : [lit]
      for (const venue of inTurn) {
        turn++
        const pool = fits
          .filter((bar) => bar.index === venue && !(current && isSame(bar, current)))
          .toSorted((left, right) => score(right) - score(left))
          .slice(0, 3)
        const chosen = pool[Math.floor(random() * pool.length)]
        if (!chosen) continue
        until = now + HOLD_MS
        return chosen
      }
      return kept
    },
  }
}
