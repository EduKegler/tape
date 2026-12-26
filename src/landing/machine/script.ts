import { FOV, RING_WIDTH, between, clamp, ease, mix, rotation, times, turn } from './geometry'
import type { Box, Point, Pose } from './geometry'

export const LAYERS = ['first', 'apart', 'across'] as const
export type Layer = (typeof LAYERS)[number]

type Span = readonly [from: number, to: number]
/** Phones first show the headline over the rings, then the rings alone with the bar they name. That second stop has no layer of its own. */
export type Stop = Layer | 'play'

type Move =
  | 'textOut'
  | 'toPlay'
  | 'playIn'
  | 'playOut'
  | 'explode'
  | 'tagsIn'
  | 'gapIn'
  | 'gapOut'
  | 'tagsOut'
  | 'toRow'
  | 'cardsIn'
  | 'cardsOut'
  | 'toStrips'
  | 'linesIn'

interface Script {
  /** Where each move happens, in screens of scroll. Text leaves before the rings cross its place and comes in as they land. */
  readonly moves: Readonly<Record<Move, Span>>
  readonly end: number
  readonly stops: Readonly<Record<Stop, number>>
}

const NEVER: Span = [90, 91]

const WIDE: Script = {
  moves: {
    textOut: [0.06, 0.29],
    toPlay: NEVER,
    playIn: NEVER,
    playOut: NEVER,
    explode: [0.3, 1],
    tagsIn: [0.7, 0.9],
    gapIn: [0.95, 1.07],
    gapOut: [1.37, 1.47],
    tagsOut: [1.43, 1.53],
    toRow: [1.51, 2],
    cardsIn: [1.93, 2.09],
    cardsOut: [2.45, 2.59],
    toStrips: [2.57, 3.07],
    linesIn: [3, 3.14],
  },
  end: 3.7,
  stops: { first: 0, play: 0, apart: 2.27, across: 3.4 },
}

const PHONE: Script = {
  moves: {
    textOut: [0.05, 0.24],
    toPlay: [0.08, 0.52],
    playIn: [0.4, 0.54],
    playOut: [1.04, 1.16],
    explode: NEVER,
    tagsIn: NEVER,
    gapIn: NEVER,
    gapOut: NEVER,
    tagsOut: NEVER,
    toRow: [1.08, 1.54],
    cardsIn: [1.4, 1.54],
    cardsOut: [2.28, 2.4],
    toStrips: [2.3, 2.72],
    linesIn: [2.6, 2.74],
  },
  end: 3.4,
  stops: { first: 0, play: 0.76, apart: 1.95, across: 3.15 },
}

export const scriptFor = (phone: boolean): Script => (phone ? PHONE : WIDE)

const progress = ([from, to]: Span, step: number): number => clamp((step - from) / (to - from))

/** How much of each text can be seen at a step of the pinned scene. */
export function textAt(step: number, { moves }: Script): Readonly<Record<Stop | 'tags' | 'gap', number>> {
  return {
    first: 1 - progress(moves.textOut, step),
    play: Math.min(progress(moves.playIn, step), 1 - progress(moves.playOut, step)),
    apart: Math.min(progress(moves.cardsIn, step), 1 - progress(moves.cardsOut, step)),
    across: progress(moves.linesIn, step),
    tags: Math.min(progress(moves.tagsIn, step), 1 - progress(moves.tagsOut, step)),
    gap: Math.min(progress(moves.gapIn, step), 1 - progress(moves.gapOut, step)),
  }
}

/** While the rings are named bar by bar: the first screen, and on a phone the one after it. */
export const namesBars = (step: number, phone: boolean): boolean =>
  phone ? step > PHONE.moves.playIn[0] && step < PHONE.moves.playOut[1] : step < WIDE.moves.textOut[1]

interface Stretch {
  readonly y: number
  readonly height: number
}

/** The page's boxes. Those inside a layer are measured from the layer's own corner. */
export interface Layout {
  readonly wide: number
  /** The canvas. On a phone it is as tall as the screen gets once the browser's bars are gone. */
  readonly high: number
  /** One screen of scroll. It stays the same while the browser's bars slide. */
  readonly held: number
  readonly narrow: boolean
  readonly phone: boolean
  readonly pinned: boolean
  /** The canvas scrolls with the pinned scene instead of being moved by a script, which lags behind a flick on a phone. */
  readonly anchored: boolean
  readonly scene: Stretch
  readonly layers: Readonly<Record<Layer, Stretch>>
  readonly hero: Box
  /** Where the rings go once the headline has left, on a phone. */
  readonly play: Box
  readonly rings: readonly Box[]
  readonly strips: Box
}

export interface Scene {
  readonly step: number
  readonly shift: Readonly<Record<Layer, number>>
  readonly toPlay: number
  readonly explode: number
  readonly toRow: number
  readonly toStrips: number
}

export function sceneAt(top: number, layout: Layout): Scene {
  const { scene, high, held, layers } = layout
  const { moves, end, stops } = scriptFor(layout.phone)
  if (layout.pinned) {
    const step = clamp((top - scene.y) / held, 0, end)
    const over = Math.max(0, top - (scene.y + scene.height - held))
    const shift = layout.anchored ? 0 : scene.y > top ? scene.y - top : -over
    return {
      step,
      shift: { first: shift, apart: shift, across: shift },
      toPlay: ease(progress(moves.toPlay, step)),
      explode: ease(progress(moves.explode, step)),
      toRow: progress(moves.toRow, step),
      toStrips: progress(moves.toStrips, step),
    }
  }
  const middle = top + high * 0.5
  const near = LAYERS.find((name) => middle < layers[name].y + layers[name].height) ?? 'across'
  return {
    step: stops[near],
    shift: { first: layers.first.y - top, apart: layers.apart.y - top, across: layers.across.y - top },
    toPlay: 0,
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

/** A resting bar reaches 0.68 of its ring's radius and a trade about 0.83. On a phone the swell of a trade stops there too. */
export const TALLEST_ON_PHONE = 0.83
/** Flat strips have a name right above each of them, so a trade there stops where the tallest resting bar does. */
const TALLEST_ON_STRIP = 0.68
/** The room a venue's name takes under its strip on a phone, in pixels. */
const STRIP_NAME = 24
/** Bars are drawn shorter while the rings stand in rows, which leaves the rings room to be larger. */
const ROW_BARS = 0.5
/** How far the tallest bar gets from the middle of a ring in a row, in radiuses: tilt, depth and perspective included. */
const ROW_REACH = 1.48
const ROW_GAP = 2

export const barLimit = ({ toStrips }: Scene, phone: boolean): number =>
  phone ? mix(TALLEST_ON_PHONE, TALLEST_ON_STRIP, ease(toStrips)) : Infinity

export const barScale = ({ toRow, toStrips }: Scene, phone: boolean): number =>
  phone ? mix(mix(1, ROW_BARS, ease(toRow)), 1, ease(toStrips)) : 1

const middleOf = ({ x, y, width, height }: Box) => ({ x: x + width / 2, y: y + height / 2 })

const stripRadius = (strips: Box): number => strips.width / (Math.PI * 2 * 1.04)
const stripStep = (strips: Box): number => (strips.height - 20) / 4

/** How tall the flat bars may be: they fill the room above the first strip and stop short of the text. */
export function flatHeight({ strips, narrow, phone }: Layout): number {
  const radius = stripRadius(strips)
  if (phone) {
    const free = stripStep(strips) - STRIP_NAME - radius * RING_WIDTH * 0.5
    return clamp(free / 0.87 / (radius * TALLEST_ON_STRIP), 0.6, 1.9)
  }
  const room = stripStep(strips) * 0.8 + (narrow ? 14 : 34) - radius * RING_WIDTH * 0.5
  return clamp(room / 0.87 / (radius * 0.48), 0.6, 1.9)
}

export function poseOf(index: number, scene: Scene, layout: Layout, { spin, lean, lights }: Look): Pose {
  const { narrow, phone, hero, play, wide, held, high, strips } = layout
  const { shift, toPlay, explode, toRow, toStrips } = scene
  const heroRadius = phone
    ? Math.min(wide * 0.36, hero.height * 0.62)
    : narrow
      ? Math.min(wide * 0.262, hero.height * 0.315)
      : Math.min(wide * 0.176, held * 0.28)
  const playRadius = Math.min(wide * 0.28, play.height * 0.25)
  const spreadRadius = narrow ? Math.min(wide * 0.2, held * 0.105) : Math.min(wide * 0.095, held * 0.19)
  // A ring away from the middle is seen from the side. This turns it back, so all four face the reader the same way.
  const facing = (across: number) => -Math.atan((across / wide - 0.5) * 2 * Math.tan(FOV / 2) * (wide / high))
  const spun = rotation([0, 0, 1], -spin)
  const lag = narrow ? 0 : (index - 1.5) * 0.05
  const row = ease(clamp(toRow * 1.15 - 0.075 - lag))
  const flat = ease(clamp(toStrips * 1.15 - 0.075 - lag))
  const look = { light: lights[index] ?? 1, accent: index === 1 }
  const spreadX = wide * (narrow ? 0.29 + 0.42 * (index % 2) : 0.15 + 0.232 * index)
  const heroTurn = turn(0.36 + lean.y * 0.12, -0.92 + lean.x * 0.2, -0.2)
  const spreadTurn = turn(0.3 + lean.y * 0.12, -0.5 + facing(spreadX) + lean.x * 0.2, narrow ? -0.3 : -0.1)
  const heroAt = middleOf(hero)
  const playAt = middleOf(play)
  const together = {
    x: mix(mix(heroAt.x, playAt.x, toPlay), spreadX, explode),
    y:
      shift.first
      + mix(mix(heroAt.y, playAt.y, toPlay), held * (narrow ? 0.2 + 0.215 * index : 0.62 - 0.065 * index), explode),
    radius: mix(mix(heroRadius, playRadius, toPlay), spreadRadius, explode),
    rotation: times(between(heroTurn, spreadTurn, explode), spun),
    along: (1.5 - index) * mix(RING_WIDTH + 0.022, 0, explode),
  }
  const box = layout.rings[index] ?? hero
  const ringX = box.x + box.width / 2
  const alone = {
    x: ringX,
    y: shift.apart + box.y + box.height / 2,
    radius: phone
      ? Math.min(box.width * 0.4, (box.height / 2 - ROW_GAP) / ROW_REACH)
      : Math.min(box.width * 0.37, box.height * 0.31),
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
