import { useEffect, useState } from 'react'
import type { Facts, Stage } from './machine/stage'
import styles from './landing.module.css'

const EVERY_MS = 500
/** The page is still loading before this, and a pause then says nothing about the drawing. */
const SETTLE_MS = 3_000

interface Rates {
  readonly now: number
  readonly lowest: number | null
  readonly draws: number
  readonly facts: Facts | null
  /** Why the drawing did not start. It may have happened before this was loaded. */
  readonly failure: string | undefined
}

function useRates(stage: Stage | null): Rates {
  const [rates, setRates] = useState<Rates>({ now: 0, lowest: null, draws: 0, facts: null, failure: undefined })
  useEffect(() => {
    const born = performance.now()
    let since = born
    let frames = 0
    let drawn = stage?.facts().draws ?? 0
    let running = 0
    const restart = () => {
      since = performance.now()
      frames = 0
    }
    const frame = (time: number) => {
      running = requestAnimationFrame(frame)
      frames++
      const spent = time - since
      if (spent < EVERY_MS) return
      const facts = stage?.facts() ?? null
      const draws = facts?.draws ?? 0
      const now = Math.round((frames * 1000) / spent)
      const { still: failure } = document.querySelector<HTMLElement>('[data-still]')?.dataset ?? {}
      const next = { now, draws: Math.round(((draws - drawn) * 1000) / spent), facts, failure }
      const counts = time - born > SETTLE_MS
      setRates(({ lowest }) => ({ ...next, lowest: counts ? Math.min(lowest ?? now, now) : lowest }))
      drawn = draws
      since = time
      frames = 0
    }
    running = requestAnimationFrame(frame)
    document.addEventListener('visibilitychange', restart)
    return () => {
      cancelAnimationFrame(running)
      document.removeEventListener('visibilitychange', restart)
    }
  }, [stage])
  return rates
}

function useLastError(): string | null {
  const [last, setLast] = useState<string | null>(null)
  useEffect(() => {
    const onError = (event: ErrorEvent) => setLast(event.message)
    const onRejection = (event: PromiseRejectionEvent) => setLast(String(event.reason))
    addEventListener('error', onError)
    addEventListener('unhandledrejection', onRejection)
    return () => {
      removeEventListener('error', onError)
      removeEventListener('unhandledrejection', onRejection)
    }
  }, [])
  return last
}

/** One screenshot of this says how the page runs on a phone that is not here. */
export default function Readout({ stage }: { readonly stage: Stage | null }) {
  const { now, lowest, draws, facts, failure } = useRates(stage)
  const error = useLastError()
  return (
    <pre className={styles.readout} aria-hidden>
      {[
        `${now} fps, lowest ${lowest ?? '-'}`,
        facts ? `${draws} drawings a second` : 'still picture',
        ...(facts ? [`quality ${facts.tier + 1} of ${facts.tiers}`] : []),
        `pixels ${facts?.ratio.toFixed(2) ?? '-'} of ${devicePixelRatio}`,
        `${innerWidth} x ${innerHeight}, screen ${screen.width} x ${screen.height}`,
        `error: ${error ?? failure ?? 'none'}`,
      ].join('\n')}
    </pre>
  )
}
