import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { MARK, WORDMARK } from '#/ui/TapeMark'
import { GapHeading, GapLine } from './Figures'
import { GapChart } from './GapChart'
import { OpenBook, SOURCE, SourceLink } from './Links'
import type { Stage } from './machine/stage'
import { BTC, MarketProvider } from './market'
import { SAVES_FRAME, SaveFrame, Sound } from './Tools'
import { Scene } from './Scene'
import { Terminal } from './Terminal'
import { TRADES_ON } from './words'
import styles from './landing.module.css'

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

function PageHeader({ stage }: { readonly stage: Stage | null }) {
  const past = usePastFirst()
  return (
    <header className={styles.header} data-past={past || undefined}>
      <Link to="/$venue/$base" params={{ venue: 'hyperliquid', base: BTC }} className={styles.brand}>
        <svg role="img" aria-label="Tape" viewBox="0 0 95 32">
          <path fill="currentColor" d={`${MARK}${WORDMARK}`} />
        </svg>
      </Link>
      <div className={styles.tools}>
        {stage && <Sound isTucked={past} />}
        {stage && SAVES_FRAME && !past && <SaveFrame stage={stage} />}
        {past && <OpenBook />}
      </div>
    </header>
  )
}

function Page() {
  const [stage, setStage] = useState<Stage | null>(null)
  return (
    <div className={styles.page}>
      <a className={styles.skip} href="#venues">
        Skip to the four venues
      </a>
      <PageHeader stage={stage} />
      <main>
        <Scene stage={stage} onStage={setStage} />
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
