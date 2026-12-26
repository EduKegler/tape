import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { BTC, useReading } from './market'
import styles from './landing.module.css'
import picture from './terminal.webp'

const TerminalPanels = lazy(() => import('./TerminalPanels'))

export function Terminal() {
  const box = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const isLive = useReading(({ venues }) => venues.hyperliquid.state === 'live')
  useEffect(() => {
    if (!box.current) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        setNear(true)
        observer.disconnect()
      },
      { rootMargin: '600px' },
    )
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])
  return (
    <figure>
      <div ref={box} className={styles.screen}>
        <img
          src={picture}
          alt="Tape's trading screen for BTC on Hyperliquid, with the chart, depth, one order book, trades, and a table of the best bid and ask on the four venues."
          width={2000}
          height={1250}
          loading="lazy"
        />
        {near && (
          <div inert>
            <Suspense>
              <TerminalPanels />
            </Suspense>
          </div>
        )}
        <Link
          to="/$venue/$base"
          params={{ venue: 'hyperliquid', base: BTC }}
          aria-label="Open the order book for BTC on Hyperliquid"
          className={styles.cover}
        />
      </div>
      <figcaption className={styles.caption}>
        <span>{near ? 'The real panels, read only here.' : 'The real screen, captured Dec 26, 2026.'}</span>
        {near && isLive && <span>Market panels: live now, straight from the venues.</span>}
      </figcaption>
    </figure>
  )
}
