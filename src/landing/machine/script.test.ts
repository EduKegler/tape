import { describe, expect, it } from 'vitest'
import { LAYERS, SCRIPT_END, STOPS, poseOf, sceneAt, textAt } from './script'
import type { Layout } from './script'

const layout: Layout = {
  wide: 1440,
  high: 900,
  held: 900,
  phone: false,
  pinned: true,
  scene: { y: 0, height: (SCRIPT_END + 1) * 900 },
  layers: { first: { y: 0, height: 900 }, apart: { y: 0, height: 900 }, across: { y: 0, height: 900 } },
  hero: { x: 600, y: 80, width: 770, height: 700 },
  rings: [0, 1, 2, 3].map((index) => ({ x: 48 + index * 340, y: 200, width: 310, height: 400 })),
  strips: { x: 168, y: 340, width: 1200, height: 500 },
}

describe('the pinned scene', () => {
  it('never shows two layers of text at once', () => {
    for (let step = 0; step <= SCRIPT_END; step += 0.01) {
      const text = textAt(step)
      expect(LAYERS.filter((layer) => text[layer] > 0).length, `at ${step.toFixed(2)}`).toBeLessThanOrEqual(1)
    }
  })

  it('never leaves the drawing without text for more than half a screen of scroll', () => {
    let empty = 0
    for (let step = 0; step <= SCRIPT_END; step += 0.01) {
      empty = Math.max(...Object.values(textAt(step))) > 0 ? 0 : empty + 0.01
      expect(empty, `at ${step.toFixed(2)}`).toBeLessThanOrEqual(0.5)
    }
  })

  it('shows a layer in full at the stop the keyboard goes to', () => {
    for (const layer of LAYERS) expect(textAt(STOPS[layer])[layer]).toBe(1)
  })

  it('moves the scene off with the page once its scroll is used up', () => {
    const end = layout.scene.height - layout.held
    expect(sceneAt(end, layout).shift.across).toBeCloseTo(0)
    expect(sceneAt(end + 100, layout).shift.across).toBe(-100)
  })

  it('ends with the four books flat, one under the other', () => {
    const scene = sceneAt(SCRIPT_END * layout.high, layout)
    const poses = [0, 1, 2, 3].map((index) =>
      poseOf(index, scene, layout, { spin: 1, lean: { x: 0, y: 0 }, lights: [1, 1, 1, 1] }),
    )
    for (const pose of poses) expect(pose.bend).toBe(0)
    expect(poses.map((pose) => pose.y)).toEqual(poses.map((pose) => pose.y).toSorted((left, right) => left - right))
    expect(new Set(poses.map((pose) => pose.x)).size).toBe(1)
  })
})
