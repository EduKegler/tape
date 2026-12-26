import { useEffect, useRef } from 'react'
import type { VenueId } from '@tape/core/ids'
import { reducedMotion } from '#/wallet/motion'
import { useMarket } from './market'
import type { Point } from './market'
import { money, nameOf } from './words'
import styles from './landing.module.css'

/** Hyperliquid has the accent. The labels tell the other three apart. */
const TONES: Record<VenueId, string> = {
  binance: '#ecebe8',
  hyperliquid: '#97fce4',
  dydx: '#7d8086',
  orderly: '#b0b2b7',
}
/** Last is on top. */
const LAYERS: readonly VenueId[] = ['binance', 'dydx', 'orderly', 'hyperliquid']

interface Scale {
  low: number
  high: number
}

interface End {
  readonly venue: VenueId
  readonly mid: number
  readonly tipY: number
  labelY: number
}

function scaleFor(points: readonly Point[], previous: Scale | null): Scale | null {
  const mids = points.flatMap((point) => Object.values(point.mids))
  if (mids.length === 0) return null
  const low = Math.min(...mids)
  const high = Math.max(...mids)
  const pad = Math.max(3, (high - low) * 0.16)
  const want = { low: low - pad, high: high + pad }
  if (!previous) return want
  return {
    low: previous.low + (want.low - previous.low) * 0.12,
    high: previous.high + (want.high - previous.high) * 0.12,
  }
}

/** Puts each label at the end of its line and moves labels apart where two prices are close. */
function spreadLabels(ends: End[], step: number, height: number) {
  ends.sort((left, right) => left.tipY - right.tipY)
  let above = -step / 2
  for (const end of ends) above = end.labelY = Math.max(end.tipY, above + step)
  let limit = height - step / 2
  for (const end of ends.toReversed()) {
    end.labelY = Math.min(end.labelY, limit)
    limit = end.labelY - step
  }
}

function fit(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const ratio = Math.min(2, devicePixelRatio || 1)
  const width = Math.round(canvas.clientWidth * ratio)
  const height = Math.round(canvas.clientHeight * ratio)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const pen = canvas.getContext('2d')
  pen?.setTransform(ratio, 0, 0, ratio, 0, 0)
  return pen
}

function draw(canvas: HTMLCanvasElement, points: readonly Point[], now: number, scale: Scale) {
  const pen = fit(canvas)
  const first = points[0]
  const last = points.at(-1)
  if (!pen || !first || !last) return
  const { clientWidth: width, clientHeight: height } = canvas
  pen.clearRect(0, 0, width, height)
  const phone = width < 700
  const right = width - (phone ? 162 : 250)
  const span = Math.max(5_000, now - first.at)
  const toX = (at: number) => right - ((now - at) / span) * right
  const toY = (price: number) => height - ((price - scale.low) / (scale.high - scale.low)) * height
  const thick = phone ? 7 : 11
  pen.lineJoin = 'miter'
  pen.lineWidth = thick
  const ends: End[] = []
  for (const venue of LAYERS) {
    const mid = last.mids[venue]
    if (mid === undefined) continue
    pen.strokeStyle = TONES[venue]
    pen.beginPath()
    let previousY: number | null = null
    for (const { at, mids } of points) {
      const price = mids[venue]
      if (price === undefined) continue
      const pointX = toX(at)
      const pointY = toY(price)
      if (previousY === null) pen.moveTo(pointX, pointY)
      else pen.lineTo(pointX, previousY)
      pen.lineTo(pointX, pointY)
      previousY = pointY
    }
    const tipY = toY(mid)
    pen.lineTo(right, tipY)
    pen.stroke()
    ends.push({ venue, mid, tipY, labelY: tipY })
  }
  const step = phone ? 32 : 42
  spreadLabels(ends, step, height)
  pen.textBaseline = 'middle'
  pen.font = `600 ${phone ? 13 : 17}px 'Inter Variable', system-ui, sans-serif`
  for (const { venue, mid, tipY, labelY } of ends) {
    pen.fillStyle = TONES[venue]
    pen.beginPath()
    pen.moveTo(right - 1, tipY - thick / 2)
    pen.lineTo(right + 14, labelY - step / 2 + 2)
    pen.lineTo(width, labelY - step / 2 + 2)
    pen.lineTo(width, labelY + step / 2 - 2)
    pen.lineTo(right + 14, labelY + step / 2 - 2)
    pen.lineTo(right - 1, tipY + thick / 2)
    pen.fill()
    pen.fillStyle = '#000'
    pen.textAlign = 'left'
    pen.fillText(nameOf(venue), right + (phone ? 20 : 26), labelY + 1)
    pen.textAlign = 'right'
    pen.fillText(money(mid, phone ? 0 : 1), width - (phone ? 10 : 18), labelY + 1)
  }
}

export function GapChart() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const market = useMarket()
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let scale: Scale | null = null
    let source = market.reading.get().source
    let running = 0
    let nextAt = 0
    const every = reducedMotion() ? 1_000 : 33
    const frame = (time: number) => {
      running = requestAnimationFrame(frame)
      if (time < nextAt) return
      nextAt = time + every
      const current = market.reading.get().source
      if (current !== source) scale = null
      source = current
      const points = market.history()
      scale = scaleFor(points, scale)
      const now = source === 'live' ? Date.now() : (points.at(-1)?.at ?? 0)
      if (scale) draw(element, points, now, scale)
    }
    const observer = new IntersectionObserver((entries) => {
      cancelAnimationFrame(running)
      if (entries.at(-1)?.isIntersecting) running = requestAnimationFrame(frame)
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(running)
    }
  }, [market])
  return <canvas ref={canvas} className={styles.lines} aria-hidden />
}
