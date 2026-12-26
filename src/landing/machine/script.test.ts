import { describe, expect, it } from 'vitest'
import { DISTANCE, FOV, RING_WIDTH, times } from './geometry'
import type { Pose, Rotation } from './geometry'
import { LAYERS, TALLEST_ON_PHONE, barScale, namesBars, poseOf, sceneAt, scriptFor, textAt } from './script'
import type { Layout } from './script'

const WIDE = scriptFor(false)
const PHONE = scriptFor(true)

const layout: Layout = {
  wide: 1440,
  high: 900,
  held: 900,
  narrow: false,
  phone: false,
  pinned: true,
  anchored: false,
  scene: { y: 0, height: (WIDE.end + 1) * 900 },
  layers: { first: { y: 0, height: 900 }, apart: { y: 0, height: 900 }, across: { y: 0, height: 900 } },
  hero: { x: 600, y: 80, width: 770, height: 700 },
  play: { x: 0, y: 0, width: 0, height: 0 },
  rings: [0, 1, 2, 3].map((index) => ({ x: 48 + index * 340, y: 200, width: 310, height: 400 })),
  strips: { x: 168, y: 340, width: 1200, height: 500 },
}

describe.each([
  ['on a wide screen', WIDE, LAYERS, 0.5],
  ['on a phone', PHONE, ['first', 'play', 'apart', 'across'] as const, 0.26],
])('the pinned scene %s', (_, script, screens, longest) => {
  it('never shows two layers of text at once', () => {
    for (let step = 0; step <= script.end; step += 0.01) {
      const text = textAt(step, script)
      expect(screens.filter((screen) => text[screen] > 0).length, `at ${step.toFixed(2)}`).toBeLessThanOrEqual(1)
    }
  })

  it('never leaves the drawing without text for long', () => {
    let empty = 0
    for (let step = 0; step <= script.end; step += 0.01) {
      empty = Math.max(...Object.values(textAt(step, script))) > 0 ? 0 : empty + 0.01
      expect(empty, `at ${step.toFixed(2)}`).toBeLessThanOrEqual(longest)
    }
  })

  it('shows a screen in full at its stop', () => {
    for (const screen of screens) expect(textAt(script.stops[screen], script)[screen]).toBe(1)
  })
})

describe('a phone', () => {
  const phone: Layout = {
    ...layout,
    wide: 393,
    high: 739,
    held: 659,
    narrow: true,
    phone: true,
    anchored: true,
    scene: { y: 0, height: (PHONE.end + 1) * 659 },
    hero: { x: 0, y: 44, width: 393, height: 350 },
    play: { x: 0, y: 206, width: 393, height: 387 },
  }
  it('names bars only on the screen that says what a bar is', () => {
    expect(namesBars(PHONE.stops.first, true)).toBe(false)
    expect(namesBars(PHONE.stops.play, true)).toBe(true)
    expect(namesBars(PHONE.stops.apart, true)).toBe(false)
  })

  it('leaves it to the page to scroll the drawing away', () => {
    expect(sceneAt(phone.scene.height, phone).shift.across).toBe(0)
  })
})

/** The highest and lowest pixel a ring can draw when every bar is as tall as the drawing allows. */
function reachOf(pose: Pose, high: number, tall: number) {
  const unit = (2 * DISTANCE * Math.tan(FOV / 2)) / high
  const [axisX, axisY, axisZ, real] = pose.rotation
  const back: Rotation = [-axisX, -axisY, -axisZ, real]
  const rows = Array.from({ length: 720 }, (_, at) => {
    const angle = (Math.floor(at / 2) * Math.PI) / 180
    const deep = pose.along + (at % 2 ? 0.5 : -0.5) * RING_WIDTH
    const tip: Rotation = [(1 + tall) * Math.sin(angle), (1 + tall) * Math.cos(angle), deep, 0]
    const [, up, near] = times(times(pose.rotation, tip), back)
    const size = pose.radius * unit
    const world = (high / 2 - pose.y) * unit + up * size
    return high / 2 - (world * DISTANCE) / (DISTANCE - near * size) / unit
  })
  return { top: Math.min(...rows), bottom: Math.max(...rows) }
}

describe.each([
  [375, 667],
  [393, 659],
  [393, 852],
  [430, 932],
])('the tallest bars on a phone of %i by %i', (wide, held) => {
  // The boxes the styles give: a title that ends above the list, and four rows that share the rest.
  const titleEnd = 62 + Math.min(wide * 0.1, 46) * 0.95
  const row = (held - 14 - titleEnd - 6) / 4
  const small: Layout = {
    wide,
    high: held,
    held,
    narrow: true,
    phone: true,
    pinned: true,
    anchored: true,
    scene: { y: 0, height: (PHONE.end + 1) * held },
    layers: { first: { y: 0, height: held }, apart: { y: 0, height: held }, across: { y: 0, height: held } },
    hero: { x: 0, y: 44, width: wide, height: held / 2 },
    play: { x: 0, y: 206, width: wide, height: held - 272 },
    rings: [0, 1, 2, 3].map((index) => ({
      x: 20,
      y: titleEnd + 6 + row * index,
      width: (wide - 54) / 2,
      height: row,
    })),
    strips: { x: 20, y: held * 0.45, width: wide - 40, height: held * 0.5 },
  }
  const reachAt = (step: number) => {
    const scene = sceneAt(step * held, small)
    return [0, 1, 2, 3].map((index) =>
      reachOf(
        poseOf(index, scene, small, { spin: 0, lean: { x: 0, y: 0 }, lights: [1, 1, 1, 1] }),
        held,
        TALLEST_ON_PHONE * barScale(scene, true),
      ),
    )
  }

  it('stay under the title for as long as it can be read', () => {
    for (let step = PHONE.moves.cardsIn[0]; step < PHONE.moves.cardsOut[1]; step += 0.01)
      expect(Math.min(...reachAt(step).map(({ top }) => top)), `at ${step.toFixed(2)}`).toBeGreaterThan(titleEnd)
  })

  it('stay in the row of their own venue', () => {
    reachAt(PHONE.stops.apart).forEach(({ top, bottom }, index) => {
      const slot = small.rings[index]!
      expect(top).toBeGreaterThanOrEqual(slot.y)
      expect(bottom).toBeLessThanOrEqual(slot.y + slot.height)
    })
  })

  it('stay between the line of the named bar and the hint', () => {
    const reaches = reachAt(PHONE.stops.play)
    expect(Math.min(...reaches.map(({ top }) => top))).toBeGreaterThan(210)
    expect(Math.max(...reaches.map(({ bottom }) => bottom))).toBeLessThan(held - 43)
  })
})

describe('the scene on a wide screen', () => {
  it('moves the scene off with the page once its scroll is used up', () => {
    const end = layout.scene.height - layout.held
    expect(sceneAt(end, layout).shift.across).toBeCloseTo(0)
    expect(sceneAt(end + 100, layout).shift.across).toBe(-100)
  })

  it('ends with the four books flat, one under the other', () => {
    const scene = sceneAt(WIDE.end * layout.high, layout)
    const poses = [0, 1, 2, 3].map((index) =>
      poseOf(index, scene, layout, { spin: 1, lean: { x: 0, y: 0 }, lights: [1, 1, 1, 1] }),
    )
    for (const pose of poses) expect(pose.bend).toBe(0)
    expect(poses.map((pose) => pose.y)).toEqual(poses.map((pose) => pose.y).toSorted((left, right) => left - right))
    expect(new Set(poses.map((pose) => pose.x)).size).toBe(1)
  })
})
