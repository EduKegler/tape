import { FOV, RING_WIDTH, between, clamp, ease, mix, rotation, times, turn } from './geometry'
import type { Box, Point, Pose } from './geometry'

export const LAYERS = ['first', 'apart', 'across'] as const
export type Layer = (typeof LAYERS)[number]

type Span = readonly [from: number, to: number]

/** Where each move happens, in screens of scroll. Text leaves before the rings cross its place and comes in after they land. */
export const SCRIPT = {
  textOut: [0.06, 0.29],
  explode: [0.3, 1.05],
  tagsIn: [0.8, 1],
  gapIn: [1, 1.12],
  gapOut: [1.42, 1.52],
  tagsOut: [1.48, 1.58],
  toRow: [1.56, 2.16],
  cardsIn: [2.12, 2.28],
  cardsOut: [2.64, 2.78],
  toStrips: [2.76, 3.36],
  linesIn: [3.34, 3.48],
} as const satisfies Record<string, Span>

export const SCRIPT_END = 4.05
export const STOPS: Readonly<Record<Layer, number>> = { first: 0, apart: 2.46, across: 3.75 }

const progress = ([from, to]: Span, step: number): number => clamp((step - from) / (to - from))

/** How much of each text can be seen at a step of the pinned scene. */
export function textAt(step: number): Readonly<Record<Layer | 'tags' | 'gap', number>> {
  return {
    first: 1 - progress(SCRIPT.textOut, step),
    apart: Math.min(progress(SCRIPT.cardsIn, step), 1 - progress(SCRIPT.cardsOut, step)),
    across: progress(SCRIPT.linesIn, step),
    tags: Math.min(progress(SCRIPT.tagsIn, step), 1 - progress(SCRIPT.tagsOut, step)),
    gap: Math.min(progress(SCRIPT.gapIn, step), 1 - progress(SCRIPT.gapOut, step)),
  }
}

interface Stretch {
  readonly y: number
  readonly height: number
}

/** The page's boxes. Those inside a layer are measured from the layer's own corner. */
export interface Layout {
  readonly wide: number
  readonly high: number
  readonly held: number
  readonly phone: boolean
  readonly pinned: boolean
  readonly scene: Stretch
  readonly layers: Readonly<Record<Layer, Stretch>>
  readonly hero: Box
  readonly rings: readonly Box[]
  readonly strips: Box
}

export interface Scene {
  readonly step: number
  readonly shift: Readonly<Record<Layer, number>>
  readonly explode: number
  readonly toRow: number
  readonly toStrips: number
}

export function sceneAt(top: number, layout: Layout): Scene {
  const { scene, high, held, layers } = layout
  if (layout.pinned) {
    const step = clamp((top - scene.y) / high, 0, SCRIPT_END)
    const over = Math.max(0, top - (scene.y + scene.height - held))
    const shift = scene.y > top ? scene.y - top : -over
    return {
      step,
      shift: { first: shift, apart: shift, across: shift },
      explode: ease(progress(SCRIPT.explode, step)),
      toRow: progress(SCRIPT.toRow, step),
      toStrips: progress(SCRIPT.toStrips, step),
    }
  }
  const middle = top + high * 0.5
  const near = LAYERS.find((name) => middle < layers[name].y + layers[name].height) ?? 'across'
  return {
    step: STOPS[near],
    shift: { first: layers.first.y - top, apart: layers.apart.y - top, across: layers.across.y - top },
    explode: 0,
    toRow: near === 'first' ? 0 : 1,
    toStrips: near === 'across' ? 1 : 0,
  }
}

export interface Look {
  readonly spin: number
  readonly lean: Point
  readonly lights: readonly number[]
}

const stripRadius = (strips: Box): number => strips.width / (Math.PI * 2 * 1.04)
const stripStep = (strips: Box): number => (strips.height - 20) / 4

/** How tall the flat bars may be: they fill the room above the first strip and stop short of the text. */
export function flatHeight({ strips, phone }: Layout): number {
  const radius = stripRadius(strips)
  const room = stripStep(strips) * 0.8 + (phone ? 14 : 34) - radius * RING_WIDTH * 0.5
  return clamp(room / 0.87 / (radius * 0.48), 0.6, 1.9)
}

export function poseOf(index: number, scene: Scene, layout: Layout, { spin, lean, lights }: Look): Pose {
  const { phone, hero, wide, held, high, strips } = layout
  const { shift, explode, toRow, toStrips } = scene
  const heroRadius = phone ? Math.min(wide * 0.262, hero.height * 0.315) : Math.min(wide * 0.176, held * 0.28)
  const spreadRadius = phone ? Math.min(wide * 0.2, held * 0.105) : Math.min(wide * 0.095, held * 0.19)
  // A ring away from the middle is seen from the side. This turns it back, so all four face the reader the same way.
  const facing = (across: number) => -Math.atan((across / wide - 0.5) * 2 * Math.tan(FOV / 2) * (wide / high))
  const spun = rotation([0, 0, 1], -spin)
  const lag = phone ? 0 : (index - 1.5) * 0.05
  const row = ease(clamp(toRow * 1.15 - 0.075 - lag))
  const flat = ease(clamp(toStrips * 1.15 - 0.075 - lag))
  const look = { light: lights[index] ?? 1, accent: index === 1 }
  const spreadX = wide * (phone ? 0.29 + 0.42 * (index % 2) : 0.15 + 0.232 * index)
  const heroTurn = turn(0.36 + lean.y * 0.12, -0.92 + lean.x * 0.2, -0.2)
  const spreadTurn = turn(0.3 + lean.y * 0.12, -0.5 + facing(spreadX) + lean.x * 0.2, phone ? -0.3 : -0.1)
  const together = {
    x: mix(hero.x + hero.width * 0.5, spreadX, explode),
    y:
      shift.first
      + mix(hero.y + hero.height * 0.5, held * (phone ? 0.2 + 0.215 * index : 0.62 - 0.065 * index), explode),
    radius: mix(heroRadius, spreadRadius, explode),
    rotation: times(between(heroTurn, spreadTurn, explode), spun),
    along: (1.5 - index) * mix(RING_WIDTH + 0.022, 0, explode),
  }
  const box = layout.rings[index] ?? hero
  const ringX = box.x + box.width / 2
  const alone = {
    x: ringX,
    y: shift.apart + box.y + box.height / 2,
    radius: Math.min(box.width * 0.37, box.height * 0.31),
    rotation: times(turn(0.34 + lean.y * 0.1, -0.52 + facing(ringX) + lean.x * 0.15), spun),
    along: 0,
  }
  const laid = {
    x: strips.x + strips.width / 2,
    y: shift.across + strips.y + stripStep(strips) * (index + 0.8),
    radius: stripRadius(strips),
    rotation: turn(0.52, 0),
    along: 0,
  }
  const [start, end, amount] = row < 1 ? [together, alone, row] : [alone, laid, flat]
  return {
    ...look,
    x: mix(start.x, end.x, amount),
    y: mix(start.y, end.y, amount),
    radius: start.radius * (end.radius / start.radius) ** amount,
    rotation: between(start.rotation, end.rotation, amount),
    along: mix(start.along, end.along, amount),
    bend: row < 1 ? 1 : (1 - flat) ** 1.6,
  }
}
