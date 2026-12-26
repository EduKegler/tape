import { describe, expect, it } from 'vitest'
import { createChooser } from './callout'
import type { Bar, SeenBar } from './reel'

const box = (left: number, top: number, width: number, height: number) => ({ x: left, y: top, width, height })
const nowhere = box(-1, -1, 0, 0)
const stretch = { y: 0, height: 900 }

const layout = {
  wide: 1440,
  high: 900,
  held: 900,
  narrow: false,
  phone: false,
  pinned: true,
  anchored: false,
  scene: stretch,
  layers: { first: stretch, apart: stretch, across: stretch },
  hero: box(600, 80, 760, 700),
  play: nowhere,
  rings: [],
  strips: nowhere,
}

const barOf = (index: number, change: Partial<SeenBar> = {}): SeenBar => ({
  index,
  column: 0,
  price: 49_500,
  height: 1,
  inside: true,
  x: 800,
  y: 200,
  pixels: 40,
  ...change,
})

const choose = (seen: readonly SeenBar[], { now = 0, lit = null as number | null, usd = 9_000 } = {}) => ({
  seen,
  layout,
  clearing: {
    callout: box(50, 80, 300, 120),
    rings: layout.hero,
    title: box(50, 300, 700, 260),
    lights: box(1100, 700, 260, 150),
  },
  shift: 0,
  lit,
  now,
  usdOf: () => usd,
  midOf: () => 49_550,
})

describe('the bar the callout names', () => {
  it('keeps one bar for a while, then goes to another venue', () => {
    const chooser = createChooser()
    const seen = [barOf(0), barOf(1), barOf(3)]
    const first = chooser.next(null, choose(seen))
    expect(chooser.next(first, choose(seen, { now: 2_000 }))).toBe(first)
    expect(chooser.next(first, choose(seen, { now: 9_000 }))?.index).not.toBe(first?.index)
  })

  it('is on the lit venue while one is lit, even when its bars are small', () => {
    const chooser = createChooser()
    expect(chooser.next(null, choose([barOf(0), barOf(1)], { usd: 700 }))).toBeNull()
    for (const lit of [0, 1])
      expect(chooser.next(null, choose([barOf(0), barOf(1)], { usd: 700, lit }))?.index).toBe(lit)
  })

  it.each<[string, Partial<Bar>]>([
    ['under the title', { x: 400, y: 400 }],
    ['above the line it hangs from', { y: 60 }],
    ['in the gap of the ring', { inside: false }],
    ['at the price itself, which moves', { price: 49_550 }],
  ])('is never %s', (_, where) => {
    expect(createChooser().next(null, choose([barOf(1, where)]))).toBeNull()
  })
})
