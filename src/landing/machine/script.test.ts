import { describe, expect, it } from 'vitest'
import { LAYERS, namesBars, poseOf, sceneAt, scriptFor, textAt } from './script'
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
