import { Suspense, lazy, useEffect, useState, useSyncExternalStore } from 'react'
import { Link } from '@tanstack/react-router'
import { TRADE_CONFIG } from '#/trade/config'
import { MARK, WORDMARK } from '#/ui/TapeMark'
import { GapHeading, GapLine } from './Figures'
import { GapChart } from './GapChart'
import { OpenBook, SOURCE, SourceLink } from './Links'
import type { Stage } from './machine/stage'
import { BTC, MarketProvider } from './market'
import { SAVES_FRAME, SaveFrame, Sound } from './Tools'
import { Scene } from './Scene'
import { PHONE, useScreen } from './screen'
import { Terminal } from './Terminal'
import { TRADES_ON } from './words'
import styles from './landing.module.css'

const Readout = lazy(() => import('./Readout'))
const { builder } = TRADE_CONFIG.hyperliquid

/** Only an address with ?fps loads the readout. */
function useAsksForReadout(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(location.search).has('fps'),
    () => false,
  )
}

type Place = 'first' | 'rings' | 'past'

/** The header gets its own order book link once the first one has scrolled away. On a phone the rings come in between, alone. */
function usePlace(): Place {
  const isPhone = useScreen(PHONE)
  const [place, setPlace] = useState<Place>('first')
  useEffect(() => {
    const look = () => {
      const screens = scrollY / innerHeight
      setPlace(screens <= 0.4 ? 'first' : isPhone && screens < 1.1 ? 'rings' : 'past')
    }
    look()
    addEventListener('scroll', look, { passive: true })
    return () => removeEventListener('scroll', look)
  }, [isPhone])
  return place
}

function PageHeader({ stage }: { readonly stage: Stage | null }) {
  const place = usePlace()
  const past = place === 'past'
  // On a phone the first screen has the logo and nothing else up here.
  const offersSound = useScreen(PHONE) === false || place !== 'first'
  return (
    <header className={styles.header} data-place={place}>
      <Link to="/$venue/$base" params={{ venue: 'hyperliquid', base: BTC }} className={styles.brand}>
        <svg role="img" aria-label="Tape" viewBox="0 0 95 32">
          <path fill="currentColor" d={`${MARK}${WORDMARK}`} />
        </svg>
      </Link>
      <div className={styles.tools}>
        {stage && <Sound isTucked={past || !offersSound} />}
        {stage && SAVES_FRAME && !past && <SaveFrame stage={stage} />}
        {past && <OpenBook />}
      </div>
    </header>
  )
}

function Page() {
  const [stage, setStage] = useState<Stage | null>(null)
  const asksForReadout = useAsksForReadout()
  return (
    <div className={styles.page}>
      <a className={styles.skip} href="#venues">
        Skip to the four venues
      </a>
      <PageHeader stage={stage} />
      {asksForReadout && (
        <Suspense>
          <Readout stage={stage} />
        </Suspense>
      )}
      <main>
        <Scene stage={stage} onStage={setStage} />
        <section className={styles.gap}>
          <div className={styles.row}>
            <GapHeading />
            <p>
              <GapLine />
              The gap is the highest mid price minus the lowest.{' '}
              <span className={styles.wide}>
                A mid price is halfway between a venue&apos;s best bid and best ask.
              </span>{' '}
              Binance is spot, priced in USDT. The other three are perps. A gap between them is normal.{' '}
              <span className={styles.wide}>Actual fills depend on bids, asks and available size.</span> It isn&apos;t
              free money.
            </p>
          </div>
          <GapChart />
        </section>
        <section className={styles.app}>
          <div className={styles.row}>
            <h2>One book at a time.</h2>
            <p>
              <span className={styles.wide}>
                Tape opens one order book and keeps the best bid and ask of all four venues next to it.
              </span>{' '}
              On {TRADES_ON} you can trade: a trading key made in your browser signs each order, and the order goes
              straight to the venue. Your wallet approves that key first. Tape never holds your funds and never sees
              your wallet&apos;s key.
              {builder && (
                <>
                  {' '}
                  Tape charges a {builder.f / 10}&nbsp;bp ({builder.f / 1000}%){' '}
                  <Link to="/terms" className={styles.inText}>
                    builder fee
                  </Link>{' '}
                  on the value of each Hyperliquid fill.
                </>
              )}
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
            <a href="https://eduardo.kegler.dev">eduardo.kegler.dev</a>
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
