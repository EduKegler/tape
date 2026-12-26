import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { BTC, useReading } from './market'
import { HANDSET, useScreen } from './screen'
import styles from './landing.module.css'
import phonePicture from './terminal.phone.webp'
import picture from './terminal.webp'

const TerminalPanels = lazy(() => import('./TerminalPanels'))

export function Terminal() {
  const box = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const isHandset = useScreen(HANDSET)
  const isLive = useReading(({ venues }) => venues.hyperliquid.state === 'live')
  useEffect(() => {
    // A phone keeps the picture: the panels are most of this page's code.
    if (!box.current || isHandset !== false) return undefined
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
  }, [isHandset])
  return (
    <figure>
      <div ref={box} className={styles.screen}>
        <img
          className={styles.wide}
          src={picture}
          alt="Tape's trading screen for BTC on Hyperliquid, with the chart, depth, one order book, trades, and a table of the best bid and ask on the four venues."
          width={2000}
          height={1250}
          loading="lazy"
        />
        {/* Only one of the two has a box, and the other is never fetched. */}
        <img
          className={styles.narrow}
          src={phonePicture}
          alt="Tape's order book for BTC on Hyperliquid."
          width={786}
          height={1120}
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
