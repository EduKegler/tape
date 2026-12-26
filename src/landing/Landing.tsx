import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { PINNED_BASES, VENUE_IDS } from '@tape/core/ids'
import type { VenueId } from '@tape/core/ids'
import { sendsOrders } from '#/trade/config'
import { MARK, WORDMARK } from '#/ui/TapeMark'
import { VenueLogo } from '#/ui/VenueLogo'
import { GapHeading, GapLine, GapNow, MidPrice, VenueState } from './Figures'
import { GapChart } from './GapChart'
import { BTC, MarketProvider, RECORDED_AT } from './market'
import { Terminal } from './Terminal'
import { TRADES_ON, nameOf, utcMinute } from './words'
import styles from './landing.module.css'
import still from './still.webp'

const SOURCE = 'https://github.com/EduKegler/tape'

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

const joined = (...names: readonly (string | undefined)[]) => names.join(' ')

function OpenBook() {
  return (
    <Link
      to="/$venue/$base"
      params={{ venue: 'hyperliquid', base: BTC }}
      className={joined(styles.button, styles.main)}
    >
      Open the order book
    </Link>
  )
}

function SourceLink({ children }: { readonly children: ReactNode }) {
  return (
    <a href={SOURCE} className={joined(styles.button, styles.second)}>
      {children}
    </a>
  )
}

/** The header gets its own order book link once the first one has scrolled away. */
function usePastFirst(): boolean {
  const [past, setPast] = useState(false)
  useEffect(() => {
    const look = () => setPast(scrollY > innerHeight * 0.4)
    look()
    addEventListener('scroll', look, { passive: true })
    return () => removeEventListener('scroll', look)
  }, [])
  return past
}

function PageHeader() {
  const past = usePastFirst()
  return (
    <header className={styles.header} data-past={past || undefined}>
      <Link to="/$venue/$base" params={{ venue: 'hyperliquid', base: BTC }} className={styles.brand}>
        <svg role="img" aria-label="Tape" viewBox="0 0 95 32">
          <path fill="currentColor" d={`${MARK}${WORDMARK}`} />
        </svg>
      </Link>
      <div className={styles.tools}>{past && <OpenBook />}</div>
    </header>
  )
}

function First() {
  return (
    <section className={joined(styles.layer, styles.first)}>
      <img src={still} alt="" width={1440} height={900} fetchPriority="high" className={styles.still} />
      <p className={styles.means}>Each bar is money waiting at a price.</p>
      <p className={styles.stillNote}>Picture recorded {utcMinute(RECORDED_AT)}</p>
      <ul className={styles.lights} aria-label="BTC mid prices by venue">
        {VENUE_IDS.map((venue) => (
          <li key={venue}>
            <span>{nameOf(venue)}</span>
            <MidPrice venue={venue} />
            <VenueState venue={venue} />
          </li>
        ))}
      </ul>
      <h1>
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

function VenueCard({ venue }: { readonly venue: VenueId }) {
  const trades = sendsOrders(venue)
  return (
    <li data-trade={trades || undefined}>
      <h3>
        {nameOf(venue)} <VenueLogo venue={venue} size={20} mono />
      </h3>
      <p className={styles.price}>
        <MidPrice venue={venue} /> <VenueState venue={venue} />
      </p>
      <p>
        {ABOUT[venue].kind} <span className={styles.more}>{ABOUT[venue].feed}</span>{' '}
        <span className={styles.can}>{trades ? 'You can trade here.' : 'Read only in Tape.'}</span>
      </p>
      <nav className={styles.links} aria-label={`${nameOf(venue)} markets`}>
        {PINNED_BASES.map((base) => (
          <Link key={base} to="/$venue/$base" params={{ venue, base }}>
            {base}
          </Link>
        ))}
      </nav>
    </li>
  )
}

function Page() {
  return (
    <div className={styles.page}>
      <a className={styles.skip} href="#venues">
        Skip to the four venues
      </a>
      <PageHeader />
      <main>
        <First />
        <section className={joined(styles.layer, styles.apart)} id="venues">
          <h2>One ring, one venue.</h2>
          <ul className={styles.venues}>
            {VENUE_IDS.map((venue) => (
              <VenueCard key={venue} venue={venue} />
            ))}
          </ul>
        </section>
        <section className={styles.gap}>
          <div className={styles.row}>
            <GapHeading />
            <p>
              <GapLine />
              The gap is the highest mid price minus the lowest. A mid price is halfway between a venue&apos;s best bid
              and best ask. Binance is spot, priced in USDT. The other three are perps. They follow the same coin, so a
              gap is normal. Actual fills depend on bids, asks and available size. It isn&apos;t free money.
            </p>
          </div>
          <GapChart />
        </section>
        <section className={styles.app}>
          <div className={styles.row}>
            <h2>One book at a time.</h2>
            <p>
              Tape opens one order book and keeps the best bid and ask of all four venues next to it. On {TRADES_ON} you
              can trade: a trading key made in your browser signs each order, and the order goes straight to the venue.
              Your wallet approves that key first. Tape never holds your funds and never sees your wallet&apos;s key.
            </p>
          </div>
          <Terminal />
          <div className={styles.final}>
            <OpenBook />
            <SourceLink>Source code on GitHub</SourceLink>
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <strong>Tape can&apos;t tell you where the price goes next. Neither can the guy in your DMs.</strong>
        <div>
          <p>
            Trading perps can lose you money. Tape is an interface to the venues, its source code is licensed under MIT,
            and it isn&apos;t affiliated with Binance, Hyperliquid, dYdX or Orderly.
          </p>
          <nav className={styles.links} aria-label="More">
            <a href={SOURCE}>Source code</a>
            <Link to="/terms">Terms and fees</Link>
            <a href="https://kegler.dev">kegler.dev</a>
          </nav>
        </div>
      </footer>
    </div>
  )
}

export function Landing() {
  return (
    <MarketProvider>
      <Page />
    </MarketProvider>
  )
}
