export interface Tier {
  readonly ratio: number
  readonly step: number
  readonly wait: number
}

/** What a slow machine gives up, in order: sharpness, then slices of time, then every other frame. */
export const TIERS: readonly Tier[] = [
  { ratio: 1.75, step: 1, wait: 0 },
  { ratio: 1.25, step: 1, wait: 0 },
  { ratio: 1, step: 1, wait: 0 },
  { ratio: 1, step: 2, wait: 0 },
  { ratio: 0.75, step: 2, wait: 0 },
  { ratio: 0.6, step: 4, wait: 0 },
  { ratio: 0.5, step: 5, wait: 60 },
]

const LAST = TIERS.length - 1
const SOFTWARE_TIER = LAST
const STALL_MS = 400
const WINDOW_MS = 900
const SMOOTH_MS = 23

const isSoftware = (renderer: string) => /swiftshader|llvmpipe|software|basic render/i.test(renderer)

export interface Pace {
  readonly tier: () => number
  /** Takes the time since the previous frame. Returns whether the tier changed. */
  readonly frame: (gapMs: number) => boolean
  readonly restart: () => void
}

export function createPace(renderer: string): Pace {
  const best = isSoftware(renderer) ? SOFTWARE_TIER : 0
  let tier = best
  let elapsed = 0
  let frames = 0
  let stalls = 0
  let locked = false
  const before: number[] = []

  const moveTo = (next: number) => {
    const from = tier
    tier = Math.min(LAST, next)
    return tier !== from
  }

  return {
    tier: () => tier,
    restart() {
      elapsed = 0
      frames = 0
    },
    frame(gapMs) {
      if (locked) return false
      if (gapMs > STALL_MS) {
        elapsed = 0
        frames = 0
        stalls++
        // One long gap is a hiccup. Two close together are a machine that cannot draw this at all.
        if (stalls < 2) return false
        stalls = 0
        return moveTo(tier + 3)
      }
      elapsed += gapMs
      frames++
      if (elapsed < WINDOW_MS) return false
      const average = elapsed / frames
      elapsed = 0
      frames = 0
      stalls = 0
      if (average < SMOOTH_MS) return false
      // Two steps that changed nothing mean the drawing is not the cause, as on a phone that caps every page at 30 frames.
      const twoAgo = before.at(-2)
      if (twoAgo !== undefined && average > twoAgo * 0.9) {
        locked = true
        return moveTo(best)
      }
      if (tier === LAST) return false
      before.push(average)
      return moveTo(tier + (average > 60 ? 2 : 1))
    },
  }
}
