export const COLUMNS = 128
export const SLICES = 40
export const SLICE_MS = 250
export const SLICE_Z = 0.0132
export const STEP_S = (Math.PI * 2 * 0.965) / COLUMNS
export const RING_WIDTH = (SLICES + 1) * SLICE_Z
export const BAND_SEGMENTS = 160
export const FOV = 0.72
export const DISTANCE = 6

export const clamp = (value: number, low = 0, high = 1): number => Math.min(high, Math.max(low, value))
export const ease = (value: number): number => value * value * (3 - 2 * value)
export const mix = (from: number, to: number, amount: number): number => from + (to - from) * amount

export interface Point {
  readonly x: number
  readonly y: number
}

export interface Box extends Point {
  readonly width: number
  readonly height: number
}

export const isInside = (box: Box, { x: across, y: down }: Point, pad = 0): boolean =>
  across > box.x - pad && across < box.x + box.width + pad && down > box.y - pad && down < box.y + box.height + pad

export type Rotation = readonly [x: number, y: number, z: number, w: number]

export function rotation(axis: readonly [x: number, y: number, z: number], angle: number): Rotation {
  const half = Math.sin(angle / 2)
  return [axis[0] * half, axis[1] * half, axis[2] * half, Math.cos(angle / 2)]
}

export const times = (left: Rotation, right: Rotation): Rotation => [
  left[3] * right[0] + left[0] * right[3] + left[1] * right[2] - left[2] * right[1],
  left[3] * right[1] - left[0] * right[2] + left[1] * right[3] + left[2] * right[0],
  left[3] * right[2] + left[0] * right[1] - left[1] * right[0] + left[2] * right[3],
  left[3] * right[3] - left[0] * right[0] - left[1] * right[1] - left[2] * right[2],
]

export const turn = (pitch: number, yaw: number, roll = 0): Rotation =>
  times(times(rotation([0, 0, 1], roll), rotation([1, 0, 0], pitch)), rotation([0, 1, 0], yaw))

export function between(from: Rotation, to: Rotation, amount: number): Rotation {
  const dot = from[0] * to[0] + from[1] * to[1] + from[2] * to[2] + from[3] * to[3]
  const sign = dot < 0 ? -1 : 1
  const angle = Math.acos(Math.min(1, Math.abs(dot)))
  const start = angle < 1e-3 ? 1 - amount : Math.sin((1 - amount) * angle) / Math.sin(angle)
  const end = sign * (angle < 1e-3 ? amount : Math.sin(amount * angle) / Math.sin(angle))
  return [
    from[0] * start + to[0] * end,
    from[1] * start + to[1] * end,
    from[2] * start + to[2] * end,
    from[3] * start + to[3] * end,
  ]
}

export interface Pose extends Point {
  readonly radius: number
  readonly rotation: Rotation
  /** Offset on the ring's own axis, in ring units. */
  readonly along: number
  /** 1 closes the strip of bars into a ring, 0 lays it flat. */
  readonly bend: number
  readonly light: number
  readonly accent: boolean
}
