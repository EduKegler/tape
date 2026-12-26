import { describe, expect, it } from 'vitest'
import { PHONE_TIERS, TIERS, createPace } from './pace'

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

  it('never gets blurry on a phone', () => {
    for (const { ratio } of PHONE_TIERS) expect(ratio).toBeGreaterThanOrEqual(1.5)
  })

  it('does not blame the drawing for pauses on a phone, which come from loading the page', () => {
    const pace = createPace('Apple GPU', PHONE_TIERS)
    for (const pause of [813, 2_387, 640, 500]) pace.frame(pause)
    expect(pace.tier()).toBe(0)
  })

  it('tries a better tier once more on a phone that runs smoothly again, and stays down when that fails', () => {
    const pace = createPace('Apple GPU', PHONE_TIERS)
    run(pace, 40, 23)
    expect(pace.tier()).toBe(1)
    expect(run(pace, 16.7, 400)).toBe(0)
    run(pace, 40, 23)
    expect(run(pace, 16.7, 1_000)).toBe(1)
  })
})
