import type { Store } from '@tanstack/store'
import { VENUE_IDS } from '@tape/core/ids'
import { RECORDED_AT } from '../market'
import type { Market } from '../market'
import type { Notes } from '../notes'
import { barWords, money } from '../words'
import { createBooks } from './books'
import { createChooser } from './callout'
import type { Clearing } from './callout'
import { STEP_S, clamp, isInside, mix } from './geometry'
import type { Box, Point } from './geometry'
import { PHONE_TIERS, TIERS, createPace } from './pace'
import { createReel } from './reel'
import type { Bar } from './reel'
import { LAYERS, barLimit, barScale, flatHeight, namesBars, poseOf, sceneAt, scriptFor, textAt } from './script'
import type { Layer, Layout, Scene, Stop } from './script'

const MIN_PINNED_HEIGHT = 560
/** A phone shows less on each screen, so it needs less height for it. */
const MIN_PINNED_PHONE = 480
/** Left alone, the rings sway around the side where the prices near the middle face the reader. */
const FACE = 0.95
const SWAY = 0.55
const DIM = 0.16
const BRIGHT = 1.3
const LOOK_MS = 900
const WORDS_MS = 250
const CALM_DRAW_MS = 2000
const CALM_LOOK_MS = 60_000
/** A phone nobody is touching draws half of its frames, which leaves it cooler. */
const IDLE_AFTER_MS = 700
const IDLE_DRAW_MS = 30
/** Turning a phone resizes the page more than once, and scrolls it in between. */
const TURN_MS = 700
/** Room for the words beside a mark on the strips. */
const MARK_LABEL = 92
const NOWHERE: Box = { x: -1, y: -1, width: 0, height: 0 }

interface Options {
  readonly root: HTMLElement
  readonly market: Market
  readonly notes: Store<Notes>
  /** The venue the reader points at, or null. */
  readonly litVenue: () => number | null
  /** A phone may take the graphics away from a page in the background. This runs once it gives them back. */
  readonly onRestore: () => void
}

/** What the readout behind ?fps shows. */
export interface Facts {
  readonly tier: number
  readonly tiers: number
  readonly ratio: number
  readonly draws: number
}

function part<TElement extends Element = HTMLElement>(root: HTMLElement, name: string): TElement {
  const element = root.querySelector<TElement>(`[data-part='${name}']`)
  if (!element) throw new Error(`The landing scene has no ${name}`)
  return element
}

const parts = (root: HTMLElement, name: string) => [...root.querySelectorAll<HTMLElement>(`[data-part='${name}']`)]

function boxIn(element: Element, layer: Element): Box {
  const own = element.getBoundingClientRect()
  const home = layer.getBoundingClientRect()
  return { x: own.left - home.left, y: own.top - home.top, width: own.width, height: own.height }
}

const move = (element: HTMLElement, { x, y }: Point, after = '') => {
  element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${after}`
}

const setOpacity = (element: HTMLElement | SVGElement, opacity: number) => {
  if (element.style.opacity !== String(opacity)) element.style.opacity = String(opacity)
}

/** Draws the rings and runs the scene until the returned function is called. Null without WebGL 2. */
export interface Stage {
  readonly stop: () => void
  /** Draws once more and hands over the canvas, which holds its pixels only until the browser shows the frame. */
  readonly snapshot: () => HTMLCanvasElement
  readonly facts: () => Facts
}

export function startStage({ root, market, notes, litVenue, onRestore }: Options): Stage | null {
  const born = performance.now()
  const canvas = part<HTMLCanvasElement>(root, 'stage')
  const books = createBooks(market, born)
  const made = createReel(canvas, books, born)
  if (!made) return null
  const reel = made
  // By its screen and not the window, so it stays the same phone when it is turned.
  const isHandset = Math.min(screen.width, screen.height) <= 640
  const tiers = isHandset ? PHONE_TIERS : TIERS
  const pace = createPace(reel.renderer, tiers)
  reel.setTier(pace.current())
  const chooser = createChooser()
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const phone = matchMedia('(max-width: 640px)')

  const hold = part(root, 'hold')
  const layers: Readonly<Record<Layer, HTMLElement>> = {
    first: part(root, 'first'),
    apart: part(root, 'apart'),
    across: part(root, 'across'),
  }
  const hero = part(root, 'hero')
  const playground = part(root, 'play')
  const ringSlots = parts(root, 'ring')
  const stripSlot = part(root, 'strip-slot')
  const strips = part(root, 'strips')
  const stripLabels = parts(root, 'strip-label')
  const marks = { bid: part(root, 'mark-bid'), ask: part(root, 'mark-ask') }
  const tags = parts(root, 'tag')
  const gapTag = part(root, 'gap-tag')
  const dial = parts(root, 'dial')
  const leader = part<SVGElement>(root, 'leader')
  const leaderPath = part<SVGElement>(root, 'leader-path')
  const leaderDot = part<SVGElement>(root, 'leader-dot')
  const tip = part(root, 'tip')
  const grab = part(root, 'grab')
  const callout = part(root, 'callout')
  const title = part(root, 'title')
  const lightList = part(root, 'lights')

  let layout: Layout
  let clearing: Clearing
  let stripsBox: Box

  /** Where the reader is: a stop of the scene, or how far into one of the sections after it. */
  let place: { readonly stop: Stop } | { readonly section: Element; readonly share: number } = { stop: 'first' }
  let turnedAt = -Infinity
  let wide = 0

  function notePlace() {
    if (!isHandset || performance.now() - turnedAt < TURN_MS) return
    const { scene, held } = layout
    if (scrollY < scene.y + scene.height - held * 0.5) {
      const { step } = sceneAt(scrollY, layout)
      const { stops } = scriptFor(layout.phone)
      const reached = (['across', 'apart', 'play', 'first'] as const).find((name) => step >= stops[name] - 0.45)
      place = { stop: reached ?? 'first' }
      return
    }
    const sections = [...(root.parentElement?.children ?? [])].filter((section) => section !== root)
    const section = sections.findLast((each) => each.getBoundingClientRect().top <= innerHeight / 2)
    if (!section) return
    const { top, height } = section.getBoundingClientRect()
    place = { section, share: -top / height }
  }

  function returnToPlace() {
    if ('stop' in place) {
      goTo(place.stop)
      return
    }
    const { top, height } = place.section.getBoundingClientRect()
    scrollTo({ top: scrollY + top + place.share * height, behavior: 'instant' })
  }

  function measure() {
    root.dataset.stage = 'live'
    const isPhone = phone.matches
    // Trying the pinned layout can shorten the page, and the browser would move a reader who is further down.
    root.style.minHeight = `${root.offsetHeight}px`
    root.toggleAttribute('data-pinned', !calm.matches)
    // The drawing places these labels, and a place from another size could count as text that does not fit.
    for (const label of stripLabels) label.style.top = '0'
    // While it is pinned, the scene is as tall as the screen with the browser's bars showing, wherever they are now.
    const held = hold.clientHeight
    // Text that does not fit one screen cannot be pinned: large text settings, small windows.
    const fits = Object.values(layers).every((layer) => layer.scrollHeight <= held + 1)
    const pinned = !calm.matches && held >= (isPhone ? MIN_PINNED_PHONE : MIN_PINNED_HEIGHT) && fits
    root.toggleAttribute('data-pinned', pinned)
    root.style.height = pinned ? `${(scriptFor(isPhone).end + 1) * held}px` : ''
    root.style.minHeight = ''
    const stretch = (element: HTMLElement) => ({
      y: element.getBoundingClientRect().top + scrollY,
      height: element.offsetHeight,
    })
    layout = {
      wide: document.documentElement.clientWidth,
      high: canvas.clientHeight,
      held: hold.clientHeight,
      narrow: innerWidth <= 900,
      phone: isPhone,
      pinned,
      anchored: pinned && isPhone,
      scene: stretch(root),
      layers: { first: stretch(layers.first), apart: stretch(layers.apart), across: stretch(layers.across) },
      hero: boxIn(hero, layers.first),
      play: boxIn(playground, layers.first),
      rings: ringSlots.map((slot) => boxIn(slot, layers.apart)),
      strips: boxIn(stripSlot, layers.across),
    }
    clearing = {
      callout: boxIn(callout, layers.first),
      rings: isPhone ? layout.play : layout.hero,
      // On a phone these two have left by the time a bar is named.
      title: isPhone ? NOWHERE : boxIn(title, layers.first),
      lights: isPhone ? NOWHERE : boxIn(lightList, layers.first),
    }
    stripsBox = boxIn(strips, layers.across)
    if (!layout.anchored) for (const name of ['--words', '--play']) layers.first.style.removeProperty(name)
    reel.setFlatHeight(flatHeight(layout))
    reel.resize()
    nextCalmDraw = 0
    drawnAt = -Infinity
    if (isHandset && wide !== 0 && wide !== layout.wide) turnedAt = performance.now()
    wide = layout.wide
    if (performance.now() - turnedAt < TURN_MS) returnToPlace()
  }

  let spin = 0
  let spinSpeed = 0
  let restUntil = 0
  let touched = false
  let nudged = false
  let drag: { x: number; at: number; moved: boolean } | null = null
  let pointer: Point = { x: 0, y: 0 }
  let lean: Point = { x: 0, y: 0 }
  let pointedAt: Point | null = null
  const lights = VENUE_IDS.map(() => 1)
  let bar: Bar | null = null
  let lastLit: number | null = null
  let nextLook = 0
  let nextWords = 0
  let nextCalmDraw = 0
  let lastTop = -1
  let wasLive = false
  let text = textAt(0, scriptFor(phone.matches))
  let quietSince = 0
  let drawnAt = -Infinity

  function setBar(next: Bar | null) {
    bar = next
    nextWords = 0
    reel.mark(next)
    if (!next) notes.setState((held) => (held.bar ? { ...held, bar: null } : held))
  }

  function wordsOf({ index, price }: Bar) {
    const venue = VENUE_IDS[index] ?? 'binance'
    return barWords({
      venue,
      price,
      usd: books.usdAt(index, price),
      isBid: price + 0.5 < (books.midAt(index) ?? 0),
      reading: market.reading.get().venues[venue],
      recordedAt: RECORDED_AT,
    })
  }

  function paintLayers(step: number) {
    text = layout.pinned
      ? textAt(step, scriptFor(layout.phone))
      : { first: 1, play: 0, apart: 1, across: 1, tags: 0, gap: 0 }
    for (const name of LAYERS) {
      setOpacity(layers[name], text[name])
      layers[name].toggleAttribute('data-on', text[name] > 0.5)
    }
    if (layout.phone && layout.pinned) {
      // Two screens share this layer, and the styles fade each one on its own.
      setOpacity(layers.first, text.first > 0 || text.play > 0 ? 1 : 0)
      layers.first.style.setProperty('--words', String(text.first))
      layers.first.style.setProperty('--play', String(text.play))
    }
    setOpacity(gapTag, text.gap)
    tags.forEach((tag, index) => {
      setOpacity(tag, text.tags)
      if (text.tags > 0) move(tag, reel.project(index, 0, -1), 'translate(-50%, -50%)')
    })
  }

  function paintStrips({ step, shift }: Scene) {
    const { moves, stops } = scriptFor(layout.phone)
    if (step < moves.toStrips[0]) return
    const isFlat = layout.pinned ? text.across > 0 : step === stops.across
    const reading = market.reading.get()
    const across = (side: 'bid' | 'ask') => {
      const best = reading[side]
      if (!best) return -1
      const index = VENUE_IDS.indexOf(best.venue)
      return reel.project(index, reel.alongPrice(index, best.price), 0).x - stripsBox.x
    }
    const at = { bid: across('bid'), ask: across('ask') }
    for (const side of ['bid', 'ask'] as const) {
      const isShown = isFlat && at[side] > 0 && at[side] < stripsBox.width
      setOpacity(marks[side], isShown ? 0.9 : 0)
      move(marks[side], { x: at[side], y: 0 })
    }
    /** The two labels point away from each other. A phone has no margin to spare, so there one turns back at the edge. */
    const pointsLeft = (from: number, isLower: boolean) => {
      if (!layout.phone) return isLower
      return isLower ? from > MARK_LABEL : from > stripsBox.width - MARK_LABEL
    }
    marks.bid.toggleAttribute('data-left', pointsLeft(at.bid, at.bid < at.ask))
    marks.ask.toggleAttribute('data-left', pointsLeft(at.ask, at.ask <= at.bid))
    stripLabels.forEach((label, index) => {
      label.style.top = `${reel.project(index, 0, 0, 0).y - shift.across - stripsBox.y}px`
    })
  }

  /** Prices around the mouth of the front ring, so it reads as a scale. */
  function paintDial(shift: number, amount: number) {
    if (layout.narrow || (amount === 0 && dial[0]?.style.opacity === '0')) return
    const first = Math.ceil((reel.centreOf(0) - 58) / 10) * 10
    dial.forEach((label, index) => {
      const price = first + index * 10
      const along = (price + 0.5 - reel.centreOf(0)) * STEP_S
      const at = reel.project(0, along, -0.135)
      const onLayer = { x: at.x, y: at.y - shift }
      const isAboveLead = onLayer.y < clearing.title.y + clearing.title.height
      const fits = Math.abs(along) < 2.85 && isAboveLead && !isInside(clearing.title, onLayer, 14)
      setOpacity(label, fits ? amount : 0)
      if (!fits) return
      const words = money(price)
      if (label.textContent !== words) label.textContent = words
      move(label, at, 'translate(-50%, -50%)')
    })
  }

  function paintBar(now: number, shift: number, amount: number) {
    setOpacity(leader, bar ? amount : 0)
    if (!bar || amount === 0) return
    const at = reel.barAt(bar.index, bar.column)
    // The ring moved to other prices, or the money left: look for another bar.
    if (at.price !== bar.price || books.usdAt(bar.index, bar.price) <= 0) {
      nextLook = 0
      setBar(null)
      return
    }
    const { x: left, y: top, width, height } = clearing.callout
    const right = left + width
    const rule = Math.round(shift + (layout.narrow ? top + height : top)) + 0.5
    const corner = layout.narrow ? right : Math.max(right, at.x)
    const drop = layout.narrow || at.x <= right ? `M${at.x.toFixed(1)} ${rule}` : ''
    leaderPath.setAttribute('d', `M${left} ${rule}H${corner.toFixed(1)}${drop}V${(at.y - 5).toFixed(1)}`)
    leaderDot.setAttribute('cx', at.x.toFixed(1))
    leaderDot.setAttribute('cy', at.y.toFixed(1))
    if (now < nextWords) return
    nextWords = now + WORDS_MS
    const words = wordsOf(bar)
    notes.setState((held) => ({ ...held, bar: words }))
  }

  const names = (step: number) => namesBars(step, layout.phone)

  /** While the callout is up it reads the bar under the pointer. Further down a small label does. */
  function pointBar(now: number, step: number) {
    const found = pointedAt && !drag?.moved ? reel.pick(pointedAt) : null
    setOpacity(tip, found && !names(step) ? 1 : 0)
    if (!found) {
      if (!drag?.moved) reel.mark(bar)
      return
    }
    if (names(step)) {
      if (bar?.index !== found.index || bar.column !== found.column) setBar(found)
      chooser.hold(now)
      return
    }
    reel.mark(found)
    const words = wordsOf(found)
    notes.setState((held) => ({ ...held, tip: words }))
    move(tip, {
      x: clamp(found.x + 16, 8, layout.wide - tip.offsetWidth - 8),
      y: Math.max(8, found.y - tip.offsetHeight - 10),
    })
  }

  const stopPointing = () => {
    pointedAt = null
    setOpacity(tip, 0)
    reel.mark(bar)
  }

  function turnRings(now: number, seconds: number, top: number) {
    const isAsked = litVenue() !== null
    if (!nudged && now - born > 1600) {
      nudged = true
      if (!touched && top < 40) spinSpeed = 1.5
    }
    const home = FACE + SWAY * Math.sin((now - born) / 6000)
    const away = Math.atan2(Math.sin(home - spin), Math.cos(home - spin))
    const limit = isAsked ? 5 : 0.45
    // After a drag the rings stay where the reader left them for a moment. A lit venue faces the reader at once.
    const rests = drag !== null || (!isAsked && now < restUntil)
    const want = rests ? 0 : clamp(away * (isAsked ? 4 : 0.7), -limit, limit)
    spinSpeed += (want - spinSpeed) * (1 - Math.exp(-seconds * (isAsked ? 12 : 1.4)))
    if (!drag) spin += spinSpeed * seconds
    if (layout.pinned && lastTop >= 0) spin += clamp((top - lastTop) / layout.high, -0.2, 0.2) * 0.5
    const glide = 1 - Math.exp(-seconds * 4)
    lean = { x: mix(lean.x, pointer.x, glide), y: mix(lean.y, pointer.y, glide) }
  }

  function lightRings(seconds: number, isCalm: boolean) {
    const lit = litVenue()
    lights.forEach((light, index) => {
      const want = lit === null ? 1 : lit === index ? BRIGHT : DIM
      lights[index] = isCalm ? want : mix(light, want, 1 - Math.exp(-seconds * 12))
    })
    if (lit === lastLit) return
    lastLit = lit
    nextLook = 0
    chooser.letGo()
  }

  function look(now: number, { step, shift }: Scene, isCalm: boolean) {
    const seen = reel.seenBars()
    if (seen && names(step) && !drag && !pointedAt)
      setBar(
        chooser.next(bar, {
          seen,
          layout,
          clearing,
          shift: shift.first,
          lit: litVenue(),
          now,
          usdOf: ({ index, price }) => books.usdAt(index, price),
          midOf: books.midAt,
        }),
      )
    if (!names(step)) {
      if (bar) setBar(null)
      return
    }
    if (now < nextLook) return
    nextLook = now + (isCalm ? CALM_LOOK_MS : LOOK_MS)
    reel.look()
    if (isCalm) nextCalmDraw = Math.min(nextCalmDraw, now + 120)
  }

  function paint(now: number, seconds: number, top: number) {
    const isCalm = calm.matches
    const isLive = market.reading.get().source === 'live'
    if (isLive && !wasLive) {
      wasLive = true
      setBar(null)
      nextLook = 0
    }
    if (isCalm) nextCalmDraw = now >= nextCalmDraw ? now + CALM_DRAW_MS : nextCalmDraw
    else turnRings(now, seconds, top)
    lightRings(seconds, isCalm)
    reel.update(now, isCalm ? 1 : seconds)
    const scene = sceneAt(top, layout)
    reel.setBars(barLimit(scene, layout.phone), barScale(scene, layout.phone))
    VENUE_IDS.forEach((_, index) => reel.place(index, poseOf(index, scene, layout, { spin, lean, lights })))
    paintLayers(scene.step)
    paintStrips(scene)
    look(now, scene, isCalm)
    if (pointedAt) pointBar(now, scene.step)
    const first = layout.pinned ? text.first : scene.step === scriptFor(layout.phone).stops.first ? 1 : 0
    paintDial(scene.shift.first, first)
    paintBar(now, scene.shift.first, layout.phone ? text.play : first)
    reel.draw(now)
  }

  let running = 0
  let previous = born
  let wasInView = true
  let wasLit: number | null = null

  function frame(now: number) {
    running = requestAnimationFrame(frame)
    const gap = Math.max(0, now - previous)
    previous = now
    const top = scrollY
    const isInView = top < layout.scene.y + layout.scene.height
    if (isInView !== wasInView) canvas.style.visibility = isInView ? '' : 'hidden'
    wasInView = isInView
    for (const trade of books.play(now)) if (!calm.matches) reel.addTrade(trade)
    if (!isInView) {
      pace.restart()
      return
    }
    if (!calm.matches && now - born > 900 && pace.frame(gap)) {
      reel.setTier(pace.current())
      canvas.dataset.tier = String(pace.tier())
    }
    const isStill = top === lastTop && litVenue() === wasLit && !pointedAt
    if (!isStill || drag) quietSince = now
    const isIdle = calm.matches
      ? isStill && now < nextCalmDraw
      : isHandset && now - quietSince > IDLE_AFTER_MS && now - drawnAt < IDLE_DRAW_MS
    if (!isIdle) {
      const since = isHandset ? now - drawnAt : gap
      drawnAt = now
      paint(now, Math.min(0.05, since / 1000), top)
    }
    wasLit = litVenue()
    lastTop = top
  }
  const start = () => {
    if (running || document.hidden) return
    previous = performance.now()
    pace.restart()
    running = requestAnimationFrame(frame)
  }
  const stop = () => {
    cancelAnimationFrame(running)
    running = 0
  }

  function goTo(name: Stop) {
    const { scene, held, pinned, layers: places } = layout
    const top = pinned
      ? scene.y + scriptFor(layout.phone).stops[name] * held
      : places[name === 'play' ? 'first' : name].y
    scrollTo({ top, behavior: 'instant' })
  }

  /** Going live makes the page taller. A reader who already scrolled keeps their place. */
  function settle() {
    const after = root.nextElementSibling
    const before = after?.getBoundingClientRect().top ?? 0
    const wasPast = before < innerHeight
    const wasApart = !wasPast && scrollY > innerHeight * 0.5
    measure()
    if (wasPast && after) scrollBy({ top: after.getBoundingClientRect().top - before, behavior: 'instant' })
    else if (wasApart && layout.pinned) goTo('apart')
  }

  const events = new AbortController()
  const { signal } = events
  grab.addEventListener(
    'pointerdown',
    (event) => {
      drag = { x: event.clientX, at: event.timeStamp, moved: false }
      if (event.pointerType === 'mouse') grab.setPointerCapture(event.pointerId)
      grab.toggleAttribute('data-held', true)
      pointedAt = { x: event.clientX, y: event.clientY }
    },
    { signal },
  )
  grab.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse' && !drag) return
      pointedAt = { x: event.clientX, y: event.clientY }
      if (!drag) return
      const moved = event.clientX - drag.x
      if (Math.abs(moved) > 4) drag.moved = touched = true
      if (!drag.moved) return
      const turned = moved / (layout.narrow ? 110 : 220)
      spin += turned
      spinSpeed = mix(spinSpeed, turned / Math.max(0.008, (event.timeStamp - drag.at) / 1000), 0.4)
      drag.x = event.clientX
      drag.at = event.timeStamp
    },
    { signal },
  )
  const release = (event: PointerEvent) => {
    const tapped = event.type === 'pointerup' && drag !== null && !drag.moved
    drag = null
    grab.toggleAttribute('data-held', false)
    spinSpeed = clamp(spinSpeed, -9, 9)
    restUntil = performance.now() + 3500
    if (event.pointerType === 'mouse') return
    // A tap reads the bar once and leaves it in the callout.
    const { step } = sceneAt(scrollY, layout)
    if (tapped) pointBar(performance.now(), step)
    if (tapped && !names(step)) setTimeout(stopPointing, 2500)
    else stopPointing()
  }
  grab.addEventListener('pointerup', release, { signal })
  grab.addEventListener('pointercancel', release, { signal })
  grab.addEventListener('pointerleave', (event) => event.pointerType === 'mouse' && stopPointing(), { signal })
  addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse') return
      pointer = { x: (event.clientX / innerWidth) * 2 - 1, y: (event.clientY / innerHeight) * 2 - 1 }
    },
    { signal },
  )
  // A hidden layer keeps its links in the tab order, so it opens when one of them gets focus.
  for (const name of LAYERS)
    layers[name].addEventListener('focusin', () => layout.pinned && text[name] < 0.99 && goTo(name), { signal })
  document.querySelector(`a[href='#${layers.apart.id}']`)?.addEventListener(
    'click',
    (event) => {
      if (!layout.pinned) return
      event.preventDefault()
      goTo('apart')
      layers.apart.querySelector('a')?.focus({ preventScroll: true })
    },
    { signal },
  )
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()), { signal })
  addEventListener('resize', measure, { signal })
  addEventListener('scroll', notePlace, { signal, passive: true })
  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault()
      stop()
    },
    { signal },
  )
  canvas.addEventListener('webglcontextrestored', onRestore, { signal })
  calm.addEventListener('change', measure, { signal })
  let remeasuring = 0
  const resized = new ResizeObserver(() => {
    if (!isHandset) {
      measure()
      return
    }
    // Turning a phone changes the boxes this watches while it answers, which browsers report as an error.
    cancelAnimationFrame(remeasuring)
    remeasuring = requestAnimationFrame(measure)
  })
  const stopTrades = market.onTrades((trades) => {
    if (calm.matches) return
    for (const { venue, ...trade } of trades) reel.addTrade({ ...trade, index: VENUE_IDS.indexOf(venue) })
  })

  settle()
  canvas.dataset.tier = String(pace.tier())
  // Live text can be longer or shorter than the recorded text, and moves what is below it.
  for (const element of [
    document.body,
    hero,
    title,
    callout,
    lightList,
    stripSlot,
    ...ringSlots,
    ...Object.values(layers),
  ])
    resized.observe(element)
  void document.fonts.ready.then(measure)
  start()
  return {
    stop() {
      stop()
      events.abort()
      resized.disconnect()
      cancelAnimationFrame(remeasuring)
      stopTrades()
    },
    snapshot() {
      const now = performance.now()
      paint(now, 0, scrollY)
      reel.draw(now + 1_000)
      return canvas
    },
    facts: () => ({
      tier: pace.tier(),
      tiers: tiers.length,
      ratio: canvas.width / canvas.clientWidth,
      draws: reel.draws(),
    }),
  }
}
