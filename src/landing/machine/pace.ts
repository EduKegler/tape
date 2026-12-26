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

/** A phone's pixels are small and close to the eye, so it keeps its sharpness and gives up slices, then frames. */
export const PHONE_TIERS: readonly Tier[] = [
  { ratio: 2, step: 1, wait: 0 },
  { ratio: 1.5, step: 1, wait: 0 },
  { ratio: 1.5, step: 2, wait: 0 },
  { ratio: 1.5, step: 4, wait: 0 },
  { ratio: 1.5, step: 5, wait: 30 },
]

const STALL_MS = 400
const WINDOW_MS = 900
const SMOOTH_MS = 23
/** This many smooth windows in a row, and a phone gets one tier back. */
const CALM_WINDOWS = 5

const isSoftware = (renderer: string) => /swiftshader|llvmpipe|software|basic render/i.test(renderer)

export interface Pace {
  readonly tier: () => number
  readonly current: () => Tier
  /** Takes the time since the previous frame. Returns whether the tier changed. */
  readonly frame: (gapMs: number) => boolean
  readonly restart: () => void
}

/**
 * A phone pauses while it loads the page or shows another app, so there a pause is not held against the drawing, and a
 * tier that was given up is tried once more.
 */
export function createPace(renderer: string, tiers = TIERS): Pace {
  const forgives = tiers === PHONE_TIERS
  const last = tiers.length - 1
  const best = isSoftware(renderer) ? last : 0
  let tier = best
  let elapsed = 0
  let frames = 0
  let stalls = 0
  let locked = false
  let smooth = 0
  const before: number[] = []
  const retried = new Set<number>()

  const moveTo = (next: number) => {
    const from = tier
    tier = Math.min(last, next)
    return tier !== from
  }

  return {
    tier: () => tier,
    current: () => tiers[tier]!,
    restart() {
      elapsed = 0
      frames = 0
    },
    frame(gapMs) {
      if (locked) return false
      if (gapMs > STALL_MS) {
        elapsed = 0
        frames = 0
        if (forgives) return false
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
      if (average < SMOOTH_MS) {
        smooth++
        const better = tier - 1
        if (!forgives || better < best || retried.has(better) || smooth < CALM_WINDOWS) return false
        smooth = 0
        before.length = 0
        retried.add(better)
        return moveTo(better)
      }
      smooth = 0
      // Two steps that changed nothing mean the drawing is not the cause, as on a phone that caps every page at 30 frames.
      const twoAgo = before.at(-2)
      if (twoAgo !== undefined && average > twoAgo * 0.9) {
        locked = true
        return moveTo(best)
      }
      if (tier === last) return false
      before.push(average)
      return moveTo(tier + (average > 60 ? 2 : 1))
    },
  }
}
