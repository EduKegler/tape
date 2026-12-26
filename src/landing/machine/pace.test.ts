import { describe, expect, it } from 'vitest'
import { TIERS, createPace } from './pace'

const run = (pace: ReturnType<typeof createPace>, gapMs: number, frames: number) => {
  for (let frame = 0; frame < frames; frame++) pace.frame(gapMs)
  return pace.tier()
}

describe('the drawing quality', () => {
  it('stays at its best while frames come on time', () => {
    expect(run(createPace('Apple M4'), 16.7, 600)).toBe(0)
  })

  it('goes down while frames are late', () => {
    expect(run(createPace('Old GPU'), 40, 30)).toBeGreaterThan(0)
  })

  it('comes back to its best when giving up quality does not help', () => {
    const pace = createPace('Phone in low power mode')
    expect(run(pace, 33.4, 30)).toBeGreaterThan(0)
    expect(run(pace, 33.4, 300)).toBe(0)
  })

  it('takes one long gap as a hiccup and two as a machine that cannot keep up', () => {
    const pace = createPace('Some GPU')
    expect(run(pace, 500, 1)).toBe(0)
    expect(run(pace, 500, 1)).toBe(3)
  })

  it('starts low without a graphics card', () => {
    expect(createPace('ANGLE (Google, Vulkan, SwiftShader Device)').tier()).toBe(TIERS.length - 1)
  })
})
