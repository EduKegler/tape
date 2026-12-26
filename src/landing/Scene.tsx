import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { shallow, useSelector } from '@tanstack/react-store'
import { createStore } from '@tanstack/store'
import type { Store } from '@tanstack/store'
import { PINNED_BASES, VENUE_IDS } from '@tape/core/ids'
import type { VenueId } from '@tape/core/ids'
import { report } from '#/analytics/track'
import { sendsOrders } from '#/trade/config'
import { VenueLogo } from '#/ui/VenueLogo'
import { Button } from '#/ui/primitives/Button'
import { nextFrame } from '#/wallet/motion'
import { BestPrice, GapNow, GapTag, MidPrice, PlainState, VenueState } from './Figures'
import { PHONE } from './screen'
import { NOT_LIT, litOf } from './lights'
import type { Lights } from './lights'
import { OpenBook, SourceLink } from './Links'
import { RECORDED_AT, TradeFeed, useMarket } from './market'
import type { Stage } from './machine/stage'
import type { Notes } from './notes'
import { TRADES_ON, nameOf, utcMinute } from './words'
import styles from './landing.module.css'
import still from './still.webp'
import phoneStill from './still.phone.webp'

const ABOUT: Record<VenueId, { readonly kind: string; readonly feed: string }> = {
  binance: {
    kind: 'Spot, priced in USDT.',
    feed: 'The book starts from up to 1,000 price levels a side.',
  },
  hyperliquid: {
    kind: 'Perps with USDC collateral.',
    feed: 'Hyperliquid sends up to 20 price levels a side.',
  },
  dydx: {
    kind: 'Perps on dYdX Chain, quoted in USD.',
    feed: 'The feed starts with a snapshot, then sends updates.',
  },
  orderly: {
    kind: 'Perps quoted in USDC.',
    feed: 'The feed sends a new snapshot about once a second.',
  },
}

const DIAL_MARKS = Array.from({ length: 12 }, (_, index) => index)

/** Pointing at a venue lights its ring, and so does keyboard focus. */
function lightWith(lights: Store<Lights>, venue: VenueId) {
  const set = (change: Partial<Lights>) => lights.setState((held) => ({ ...held, ...change }))
  return {
    onPointerEnter: (event: React.PointerEvent) => event.pointerType === 'mouse' && set({ hovered: venue }),
    onPointerLeave: (event: React.PointerEvent) => event.pointerType === 'mouse' && set({ hovered: null }),
    onFocus: (event: React.FocusEvent) => event.target.matches(':focus-visible') && set({ focused: venue }),
    onBlur: () => set({ focused: null }),
  }
}

function VenueRow({ venue, lights, live }: { venue: VenueId; lights: Store<Lights>; live: boolean }) {
  const pressed = useSelector(lights, (held) => held.pressed === venue)
  const facts = (
    <>
      <span>{nameOf(venue)}</span>
      <MidPrice venue={venue} />
      <VenueState venue={venue} />
    </>
  )
  if (!live) return <div className={styles.light}>{facts}</div>
  return (
    <Button
      look="row"
      className={styles.light}
      aria-pressed={pressed}
      onClick={() => lights.setState((held) => ({ ...held, pressed: pressed ? null : venue }))}
      {...lightWith(lights, venue)}
    >
      {facts}
    </Button>
  )
}

function BarNote({ notes }: { readonly notes: Store<Notes> }) {
  const bar = useSelector(notes, (held) => held.bar, { compare: shallow })
  return (
    <p className={styles.bar}>
      <b className="num">{bar?.money}</b> {bar?.where}
      {bar?.when && <span data-tone="warn"> {bar.when}</span>}
    </p>
  )
}

function Tip({ notes }: { readonly notes: Store<Notes> }) {
  const tip = useSelector(notes, (held) => held.tip, { compare: shallow })
  return (
    <div data-part="tip" className={styles.tip} aria-hidden>
      <b className="num">{tip?.money}</b>
      <span>
        {tip?.where} {tip?.when}
      </span>
    </div>
  )
}

function First({ live, lights, notes }: { live: boolean; lights: Store<Lights>; notes: Store<Notes> }) {
  return (
    <section data-part="first" className={`${styles.layer} ${styles.first}`}>
      <picture className={styles.picture}>
        <source media={PHONE} srcSet={phoneStill} />
        <img src={still} alt="" width={1440} height={900} fetchPriority="high" className={styles.still} />
      </picture>
      <div data-part="hero" className={styles.hero} />
      <div data-part="play" className={styles.play} />
      <div data-part="callout" className={styles.callout}>
        <p className={styles.means}>Each bar is money waiting at a price.</p>
        <BarNote notes={notes} />
      </div>
      <div data-part="lights" className={styles.lights}>
        <ul aria-label="BTC mid prices by venue">
          {VENUE_IDS.map((venue) => (
            <li key={venue}>
              <VenueRow venue={venue} lights={lights} live={live} />
            </li>
          ))}
        </ul>
        <p className={styles.stillNote}>Picture recorded {utcMinute(RECORDED_AT)}</p>
        <p className={styles.hint} aria-hidden>
          <span className={styles.fine}>Drag to spin it. Point at a bar to read it.</span>
          <span className={styles.coarse}>↔ Drag to spin. Tap a bar.</span>
        </p>
      </div>
      <h1 data-part="title">
        <span>Same coin.</span> <span>Four prices.</span>
      </h1>
      <div className={styles.lead}>
        <p className={styles.what}>
          Compare BTC on Binance, Hyperliquid, dYdX and Orderly, live. Open one book at a time. Trade on {TRADES_ON}.
        </p>
        <GapNow />
        <div className={styles.actions}>
          <OpenBook />
          <SourceLink>Don&apos;t trust, read the code</SourceLink>
        </div>
      </div>
      <p className={styles.noScript}>Live prices need JavaScript.</p>
    </section>
  )
}

function VenueCard({ venue, lights }: { readonly venue: VenueId; readonly lights: Store<Lights> }) {
  const trades = sendsOrders(venue)
  return (
    <li data-trade={trades || undefined} {...lightWith(lights, venue)}>
      <div data-part="ring" className={styles.ring} />
      <div className={styles.card}>
        <h3>
          {nameOf(venue)} <VenueLogo venue={venue} size={20} mono />
        </h3>
        <p className={styles.price}>
          <MidPrice venue={venue} /> <VenueState venue={venue} />
        </p>
        <p className={styles.about}>
          <span className={styles.wide}>{ABOUT[venue].kind}</span>{' '}
          <span className={styles.more}>{ABOUT[venue].feed}</span>{' '}
          <span className={styles.can}>{trades ? 'You can trade here.' : 'Read only in Tape.'}</span>
        </p>
        <nav className={styles.links} aria-label={`${nameOf(venue)} markets`}>
          {PINNED_BASES.map((base) => (
            <Link key={base} to="/$venue/$base" params={{ venue, base }}>
              {base}
            </Link>
          ))}
        </nav>
      </div>
    </li>
  )
}

function Mark({ side, children }: { readonly side: 'bid' | 'ask'; readonly children: ReactNode }) {
  return (
    <div data-part={`mark-${side}`} data-side={side} className={styles.mark} aria-hidden>
      <span>{children}</span>
    </div>
  )
}

function Across() {
  return (
    <section data-part="across" className={`${styles.layer} ${styles.across}`}>
      <h2>Now line them up.</h2>
      <dl className={styles.best}>
        <BestPrice side="bid" />
        <BestPrice side="ask" />
      </dl>
      <p className={styles.how}>
        Each strip is one venue&apos;s book.{' '}
        <span className={styles.wide}>
          Price runs left to right, one bar per dollar. The taller the bar, the more money is waiting there.
        </span>{' '}
        <PlainState />
      </p>
      <div data-part="strips" className={styles.strips}>
        <div data-part="strip-slot" className={styles.stripSlot} />
        <ul>
          {VENUE_IDS.map((venue) => (
            <li key={venue} data-part="strip-label">
              {nameOf(venue)}
              <VenueState venue={venue} />
            </li>
          ))}
        </ul>
        <Mark side="bid">Highest bid</Mark>
        <Mark side="ask">Lowest ask</Mark>
      </div>
    </section>
  )
}

function Overlays({ notes }: { readonly notes: Store<Notes> }) {
  return (
    <div className={styles.overlays} aria-hidden>
      {VENUE_IDS.map((venue) => (
        <p key={venue} data-part="tag" data-venue={venue} className={styles.tag}>
          {nameOf(venue)}
          <MidPrice venue={venue} />
        </p>
      ))}
      <div data-part="gap-tag" className={styles.gapTag}>
        <GapTag />
      </div>
      {DIAL_MARKS.map((mark) => (
        <span key={mark} data-part="dial" className={`num ${styles.dial}`} />
      ))}
      <svg data-part="leader" className={styles.leader}>
        <path data-part="leader-path" />
        <circle data-part="leader-dot" r="4.5" />
      </svg>
      <Tip notes={notes} />
    </div>
  )
}

/** Escape, or a press anywhere else, puts a pressed venue's light out. */
function usePressedRelease(lights: Store<Lights>) {
  useEffect(() => {
    const letGo = () => lights.setState((held) => (held.pressed ? { ...held, pressed: null } : held))
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && letGo()
    const onClick = (event: MouseEvent) =>
      event.target instanceof Element && !event.target.closest('[aria-pressed]') && letGo()
    addEventListener('keydown', onKey)
    document.addEventListener('click', onClick)
    return () => {
      removeEventListener('keydown', onKey)
      document.removeEventListener('click', onClick)
    }
  }, [lights])
}

export function Scene({ stage, onStage }: { stage: Stage | null; onStage: (stage: Stage | null) => void }) {
  const market = useMarket()
  const root = useRef<HTMLDivElement>(null)
  const [lights] = useState(() => createStore(NOT_LIT))
  const [notes] = useState(() => createStore<Notes>({ bar: null, tip: null }))
  const live = stage !== null
  usePressedRelease(lights)
  useEffect(() => {
    let started: Stage | null = null
    let isGone = false
    const begin = async () => {
      // The text is on screen before the drawing code is asked for.
      await nextFrame()
      await nextFrame()
      const { startStage } = await import('./machine/stage')
      const start = () => {
        if (isGone || !root.current) return
        started?.stop()
        started = startStage({
          root: root.current,
          market,
          notes,
          litVenue: () => litOf(lights.get()),
          onRestore: start,
        })
        if (!started) root.current.dataset.still = 'No WebGL 2'
        onStage(started)
      }
      start()
    }
    // The still picture stays when the drawing cannot start.
    begin().catch((error: unknown) => {
      if (root.current) root.current.dataset.still = String(error)
      report(error, 'landing', true)
    })
    return () => {
      isGone = true
      started?.stop()
      onStage(null)
    }
  }, [market, notes, lights, onStage])
  return (
    <div ref={root} className={styles.scene}>
      {live && <TradeFeed />}
      <div data-part="hold" className={styles.hold}>
        <canvas data-part="stage" className={styles.stage} aria-hidden />
        <div data-part="grab" className={styles.grab} />
        <First live={live} lights={lights} notes={notes} />
        <section data-part="apart" className={`${styles.layer} ${styles.apart}`} id="venues">
          <h2>One ring, one venue.</h2>
          <ul className={styles.venues}>
            {VENUE_IDS.map((venue) => (
              <VenueCard key={venue} venue={venue} lights={lights} />
            ))}
          </ul>
        </section>
        <Across />
        <Overlays notes={notes} />
      </div>
    </div>
  )
}
