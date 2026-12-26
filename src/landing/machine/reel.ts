import { VENUE_IDS } from '@tape/core/ids'
import { heightOf } from './books'
import type { Books, Trade } from './books'
import {
  BAND_SEGMENTS,
  COLUMNS,
  DISTANCE,
  FOV,
  RING_WIDTH,
  SLICES,
  SLICE_MS,
  STEP_S,
  clamp,
  ease,
  mix,
} from './geometry'
import type { Point, Pose } from './geometry'
import { createAttributes, createProgram, createSighting, rendererOf } from './gl'
import type { Program } from './gl'
import type { Tier } from './pace'
import { random } from './random'
import { BAND_VERTEX, BAR_VERTEX, SOLID_FRAGMENT, SPARK_FRAGMENT, SPARK_VERTEX, TRADE_VERTEX } from './shaders'

const RINGS = VENUE_IDS.length
const ROWS = SLICES + 1
const MAX_TRADES = 192
const MAX_SPARKS = 1200
const MAX_WAVES = 8
const SPARK_MS = 1500
const READ_MS = 100
const FLUSH_MS = 140
const NEAR = 0.5
const FAR = 40

const wrap = (value: number) => ((value % COLUMNS) + COLUMNS) % COLUMNS
/** The same curve as in the bar shader. */
const tipOf = (height: number) => height * height * 0.62 + height * 0.06

/** One bar on the front edge of a ring, with its tip in pixels. */
export interface Bar extends Point {
  readonly index: number
  readonly column: number
  readonly price: number
  readonly height: number
  /** False near the gap in the ring, where bars fade out. */
  readonly inside: boolean
}

export interface SeenBar extends Bar {
  readonly pixels: number
}

interface Ring {
  /** Maps a dollar to a column. It changes once, from the recording to live, so the ring turns to its new place. */
  base: number
  centre: number
  readonly target: Float64Array
  readonly shown: Float32Array
  recorded: boolean
  liveSlices: number
  older: number
}

interface Mark {
  readonly index: number
  readonly column: number
  readonly born: number
  readonly height: number
  readonly isBuy: boolean
}

interface Spark extends Mark {
  readonly across: number
  readonly back: number
  readonly up: number
}

export function createReel(canvas: HTMLCanvasElement, books: Books, startedAt: number) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' })
  if (!gl) return null
  const bars = createProgram(gl, BAR_VERTEX, SOLID_FRAGMENT)
  const bands = createProgram(gl, BAND_VERTEX, SOLID_FRAGMENT)
  const tradeBars = createProgram(gl, TRADE_VERTEX, SOLID_FRAGMENT)
  const sparkDots = createProgram(gl, SPARK_VERTEX, SPARK_FRAGMENT)
  const noAttributes = gl.createVertexArray()
  const tradeData = createAttributes(gl, MAX_TRADES, [4, 2], 1)
  const sparkData = createAttributes(gl, MAX_SPARKS, [4, 4], 0)
  const sighting = createSighting(gl)

  const texels = new Float32Array(COLUMNS * ROWS * RINGS)
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)

  const rings = VENUE_IDS.map((): Ring => ({
    base: 0,
    centre: books.recordedFirst + COLUMNS / 2,
    target: new Float64Array(COLUMNS),
    shown: new Float32Array(COLUMNS),
    recorded: true,
    liveSlices: Infinity,
    older: 1,
  }))
  const scratch = new Float64Array(COLUMNS)
  const rowStart = (index: number, row: number) => (index * ROWS + row) * COLUMNS
  let head = 0
  let flowStart = startedAt
  let recordedFrame = 0

  function readTarget(ring: Ring, index: number) {
    const first = ring.recorded ? books.recordedFirst : Math.floor(ring.centre + ring.base) - COLUMNS / 2
    if (ring.recorded) books.recordedRow(index, recordedFrame, scratch)
    else books.row(index, first, scratch)
    scratch.forEach((height, slot) => {
      ring.target[wrap(first - ring.base + slot)] = height
    })
  }

  rings.forEach((ring, index) => {
    for (let slice = 1; slice <= SLICES; slice++) {
      books.recordedRow(index, books.recordedFrames - slice, scratch)
      const start = rowStart(index, (SLICES - slice) % SLICES)
      scratch.forEach((height, slot) => {
        texels[start + wrap(books.recordedFirst + slot)] = height
      })
    }
    readTarget(ring, index)
    ring.shown.set(ring.target)
    texels.set(ring.shown, rowStart(index, SLICES))
  })
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, COLUMNS, ROWS * RINGS, 0, gl.RED, gl.FLOAT, texels)

  const trades: Mark[] = []
  const sparks: Spark[] = []
  const waves: Mark[] = []
  const waiting = new Map<string, Trade>()
  let hover: readonly [index: number, column: number] = [-1, -1]
  let nextRead = 0
  let nextFlush = 0

  const models = new Float32Array(16 * RINGS)
  const looks = new Float32Array(4 * RINGS)
  const fades = new Float32Array(4 * RINGS)
  const waveData = new Float32Array(4 * MAX_WAVES)
  const projection = new Float32Array(16)
  let width = 1
  let height = 1
  let ratio = 1
  let tier: Tier = { ratio: 1, step: 1, wait: 0 }
  let lastDraw = -Infinity
  let draws = 0
  let flatHeight = 1.9
  let tallest = Infinity
  let barScale = 1
  let clock = startedAt

  const unit = () => (2 * DISTANCE * Math.tan(FOV / 2)) / height

  function resize() {
    if (!gl) return
    ratio = Math.min(devicePixelRatio || 1, tier.ratio)
    width = canvas.clientWidth || 1
    height = canvas.clientHeight || 1
    const across = Math.round(width * ratio)
    const down = Math.round(height * ratio)
    // Setting the size clears the canvas even when it is the same, and a phone asks each time its bars slide.
    if (canvas.width !== across) canvas.width = across
    if (canvas.height !== down) canvas.height = down
    const scale = 1 / Math.tan(FOV / 2)
    projection.fill(0)
    projection[0] = (scale * height) / width
    projection[5] = scale
    projection[10] = -(FAR + NEAR) / (FAR - NEAR)
    projection[11] = -1
    projection[14] = (-2 * FAR * NEAR) / (FAR - NEAR)
  }

  /** Bars of an unlit venue lie low. The same curve as stand() in the shader. */
  const standOf = (index: number) => mix(0.18, 1, ease(clamp(((looks[index * 4 + 2] ?? 1) - 0.16) / 0.84)))

  function project(index: number, along: number, high: number, deep = RING_WIDTH / 2) {
    const bend = looks[index * 4] ?? 1
    const radius = 1 / bend + high
    const isFlat = bend < 0.002
    const localX = isFlat ? along : radius * Math.sin(along * bend)
    const localY = isFlat ? high : radius * Math.cos(along * bend) - 1 / bend + bend
    const from = index * 16
    const world = (axis: number) =>
      (models[from + axis] ?? 0) * localX
      + (models[from + 4 + axis] ?? 0) * localY
      + (models[from + 8 + axis] ?? 0) * deep
      + (models[from + 12 + axis] ?? 0)
    const depth = -world(2)
    const scale = DISTANCE / depth / unit()
    return { x: width / 2 + world(0) * scale, y: height / 2 - world(1) * scale, depth }
  }

  function barAt(index: number, column: number): Bar & { readonly depth: number } {
    const ring = rings[index]!
    const shown = ring.shown[wrap(column)] ?? 0
    const along = (column + 0.5 - ring.centre) * STEP_S
    const tip = project(index, along, tipOf(shown) * barScale * standOf(index))
    return { ...tip, index, column, price: column + ring.base, height: shown, inside: Math.abs(along) < 2.9 }
  }

  function addSparks({ index, column, born, height: tall, isBuy }: Mark) {
    const count = Math.min(110, 3 + Math.round(tall * tall * 150))
    const reach = 0.25 + tall * 1.1
    for (let spark = 0; spark < count; spark++)
      sparks.push({
        index,
        column,
        born,
        isBuy,
        height: tall * tall * 0.8,
        across: (random() - 0.5) * reach * 0.9,
        back: (random() - 0.35) * reach * 0.8,
        up: (0.15 + random() ** 2) * reach,
      })
    if (sparks.length > MAX_SPARKS) sparks.splice(0, sparks.length - MAX_SPARKS)
  }

  function flushTrades(now: number) {
    if (now < nextFlush) return
    nextFlush = now + FLUSH_MS
    for (const { index, isBuy, usd, price } of waiting.values()) {
      if (usd < 60) continue
      const tall = heightOf(usd)
      const mark = { index, column: price - rings[index]!.base, born: now, height: tall, isBuy }
      trades.push(mark)
      if (trades.length > MAX_TRADES) trades.shift()
      addSparks(mark)
      if (usd <= 4000) continue
      waves.push({ ...mark, height: 0.12 + tall * 0.42 })
      if (waves.length > MAX_WAVES) waves.shift()
    }
    waiting.clear()
  }

  function pushSlice(now: number) {
    if (!gl) return
    flowStart += SLICE_MS
    if (now - flowStart > 2000) flowStart = now
    rings.forEach((ring, index) => {
      texels.set(ring.shown, rowStart(index, head))
      if (!ring.recorded) ring.liveSlices++
      const row = index * ROWS + head
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, COLUMNS, 1, gl.RED, gl.FLOAT, texels, row * COLUMNS)
    })
    head = (head + 1) % SLICES
  }

  function update(now: number, seconds: number) {
    if (!gl) return
    gl.bindTexture(gl.TEXTURE_2D, texture)
    while (now - flowStart >= SLICE_MS) pushSlice(now)
    const reads = now >= nextRead
    if (reads) nextRead = now + READ_MS
    const isRecorded = books.isRecorded()
    const centre = books.centre()
    const pull = 1 - Math.exp(-seconds * 11)
    if (reads && isRecorded) recordedFrame = Math.floor(Math.max(0, now - startedAt) / SLICE_MS) % books.recordedFrames
    rings.forEach((ring, index) => {
      if (!isRecorded && ring.recorded) {
        ring.recorded = false
        ring.base = Math.round(centre) - Math.round(ring.centre)
        ring.liveSlices = 0
      }
      if (!isRecorded) ring.centre += (centre - ring.base - ring.centre) * (1 - Math.exp(-seconds * 1.6))
      ring.older = ring.liveSlices >= SLICES ? 1 : ring.older * Math.exp(-seconds * 7)
      if (reads) readTarget(ring, index)
      ring.shown.forEach((shown, slot) => {
        ring.shown[slot] = shown + ((ring.target[slot] ?? 0) - shown) * pull
      })
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, index * ROWS + SLICES, COLUMNS, 1, gl.RED, gl.FLOAT, ring.shown, 0)
      fades.set([Math.min(ring.liveSlices, 1e9) + 0.5, ring.older, 0, 0], index * 4)
    })
    flushTrades(now)
  }

  function share(program: Program) {
    if (!gl) return
    program.use()
    gl.uniformMatrix4fv(program.at('uProjection'), false, projection)
    gl.uniformMatrix4fv(program.at('uModel'), false, models)
    gl.uniform4fv(program.at('uRing'), looks)
    gl.uniform1f(program.at('uFlow'), clamp((clock - flowStart) / SLICE_MS))
    gl.uniform1f(program.at('uTall'), flatHeight)
    gl.uniform2f(program.at('uBar'), Math.min(tallest, 1000), barScale)
  }

  /** With `naming`, each bar gets a colour that says which one it is. */
  function drawBooks(naming: boolean) {
    if (!gl) return
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)
    gl.disable(gl.BLEND)
    share(bars)
    waveData.fill(-1)
    waves.forEach(({ index, column, born, height: strength }, at) => {
      waveData.set([index, (column + 0.5 - rings[index]!.centre) * STEP_S, (clock - born) / 1000, strength], at * 4)
    })
    gl.uniform4fv(bars.at('uWave'), waveData)
    gl.uniform4fv(bars.at('uFade'), fades)
    gl.uniform2f(bars.at('uHover'), hover[0], hover[1])
    gl.uniform1f(bars.at('uHead'), head + SLICES)
    gl.uniform1i(bars.at('uStep'), tier.step)
    gl.uniform1f(bars.at('uPick'), naming ? 1 : 0)
    gl.bindVertexArray(noAttributes)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, COLUMNS * (1 + Math.floor(SLICES / tier.step)) * RINGS)
    share(bands)
    gl.uniform1f(bands.at('uPick'), naming ? 1 : 0)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 12, BAND_SEGMENTS * RINGS)
  }

  function drawTrades() {
    if (!gl) return
    while (trades[0] && (clock - trades[0].born) / SLICE_MS > SLICES) trades.shift()
    if (trades.length === 0) return
    trades.forEach(({ index, column, born, height: tall, isBuy }, at) => {
      const age = clock - born
      tradeData.data.set([index, column, age / SLICE_MS, tall, isBuy ? 1 : 0, age / 1000], at * tradeData.stride)
    })
    share(tradeBars)
    tradeData.send(trades.length)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, trades.length)
  }

  function drawSparks() {
    if (!gl) return
    while (sparks[0] && clock - sparks[0].born > SPARK_MS) sparks.shift()
    if (sparks.length === 0) return
    sparks.forEach((spark, at) => {
      const { index, column, born, height: tall, across, back, up, isBuy } = spark
      const seconds = (clock - born) / 1000
      sparkData.data.set([index, column, seconds, tall, across, back, up, isBuy ? 1 : 0], at * sparkData.stride)
    })
    share(sparkDots)
    gl.uniform1f(sparkDots.at('uPixel'), ratio)
    sparkData.send(sparks.length)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(false)
    gl.drawArrays(gl.POINTS, 0, sparks.length)
    gl.depthMask(true)
  }

  /** The bars whose tip is in view in the last picture taken, with how much of each can be seen. */
  function seenBars(): readonly SeenBar[] | null {
    const picture = sighting.collect()
    if (!picture) return null
    const { pixels } = picture
    const counts = new Map<number, number>()
    for (let at = 0; at < pixels.length; at += 4) {
      const ring = pixels[at] ?? 0
      if (ring === 0 || (pixels[at + 2] ?? 0) > 12) continue
      const key = (ring - 1) * COLUMNS + (pixels[at + 1] ?? 0)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    const seen: SeenBar[] = []
    for (const [key, count] of counts) {
      const index = Math.floor(key / COLUMNS)
      const slot = key % COLUMNS
      const bar = barAt(index, Math.floor(rings[index]!.centre) - COLUMNS / 2 + slot)
      const tipX = Math.round(bar.x / 2)
      const tipY = Math.round(picture.height - bar.y / 2)
      const isTip = (offX: number, offY: number) => {
        const at = ((tipY + offY) * picture.width + tipX + offX) * 4
        return pixels[at] === index + 1 && pixels[at + 1] === slot
      }
      const around = [-2, -1, 0, 1, 2]
      if (around.some((offY) => around.some((offX) => isTip(offX, offY)))) seen.push({ ...bar, pixels: count })
    }
    return seen
  }

  return {
    renderer: rendererOf(gl),
    resize,
    draws: () => draws,
    update,
    project,
    barAt,
    seenBars,
    setTier(next: Tier) {
      tier = next
      resize()
    },
    setFlatHeight(value: number) {
      flatHeight = value
    },
    /** Limits how tall bars stand, for a screen with text right above a ring. */
    setBars(limit: number, scale: number) {
      tallest = limit
      barScale = scale
    },
    centreOf: (index: number) => rings[index]!.centre + rings[index]!.base,
    alongPrice: (index: number, price: number) => (price - rings[index]!.base - rings[index]!.centre) * STEP_S,
    addTrade(trade: Trade) {
      const key = `${trade.index}${trade.isBuy ? 'buy' : 'sell'}`
      waiting.set(key, { ...trade, usd: trade.usd + (waiting.get(key)?.usd ?? 0) })
    },
    place(index: number, pose: Pose) {
      const [qx, qy, qz, qw] = pose.rotation
      const size = pose.radius * unit()
      const axis = [2 * (qx * qz + qw * qy), 2 * (qy * qz - qw * qx), 1 - 2 * (qx * qx + qy * qy)] as const
      const slide = pose.along * size
      models.set(
        [
          size * (1 - 2 * (qy * qy + qz * qz)),
          size * 2 * (qx * qy + qw * qz),
          size * 2 * (qx * qz - qw * qy),
          0,
          size * 2 * (qx * qy - qw * qz),
          size * (1 - 2 * (qx * qx + qz * qz)),
          size * 2 * (qy * qz + qw * qx),
          0,
          size * axis[0],
          size * axis[1],
          size * axis[2],
          0,
          (pose.x - width / 2) * unit() + axis[0] * slide,
          -(pose.y - height / 2) * unit() + axis[1] * slide,
          -DISTANCE + axis[2] * slide,
          1,
        ],
        index * 16,
      )
      looks.set([pose.bend, rings[index]!.centre, pose.light, pose.accent ? 1 : 0], index * 4)
    },
    /** The bar whose tip is nearest to a point, if one is near. */
    pick(point: Point): Bar | null {
      let best: Bar | null = null
      let nearest = 22 * 22
      rings.forEach((ring, index) => {
        const first = Math.floor(ring.centre) - COLUMNS / 2
        for (let slot = 3; slot < COLUMNS - 3; slot++) {
          const bar = barAt(index, first + slot)
          if (bar.height < 0.05) continue
          const away = (bar.x - point.x) ** 2 + (bar.y - point.y) ** 2 + (bar.depth - DISTANCE) * 60
          if (away >= nearest) continue
          nearest = away
          best = bar
        }
      })
      return best
    },
    mark(bar: Pick<Bar, 'index' | 'column'> | null) {
      hover = bar ? [bar.index, bar.column] : [-1, -1]
    },
    look() {
      sighting.take(Math.max(1, width >> 1), Math.max(1, height >> 1), () => drawBooks(true))
    },
    draw(now: number) {
      if (now - lastDraw < tier.wait) return
      lastDraw = now
      draws++
      clock = now
      gl.viewport(0, 0, canvas.width, canvas.height)
      drawBooks(false)
      drawTrades()
      drawSparks()
      gl.bindVertexArray(null)
    },
  }
}
