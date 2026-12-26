import { useEffect, useState } from 'react'
import { report } from '#/analytics/track'
import { Button } from '#/ui/primitives/Button'
import type { Stage } from './machine/stage'
import { RECORDED_AT, useMarket } from './market'
import styles from './landing.module.css'

/** Off unless a build asks for it: Binance's terms for its market data don't clearly allow a saved picture of it. */
export const SAVES_FRAME = import.meta.env.VITE_LANDING_SAVE === 'true'

/** Past the first screen it leaves the header, unless it is on and may need to be stopped. */
export function Sound({ isTucked }: { readonly isTucked: boolean }) {
  const market = useMarket()
  const [audio, setAudio] = useState<AudioContext | null>(null)
  useEffect(() => {
    if (!audio) return undefined
    let stop = () => {}
    let isGone = false
    const listen = async () => {
      const { createClicks } = await import('./sound')
      if (!isGone) stop = market.onTrades(createClicks(audio))
    }
    listen().catch((error: unknown) => report(error, 'landing', true))
    return () => {
      isGone = true
      stop()
      void audio.close()
    }
  }, [market, audio])
  if (isTucked && !audio) return null
  // Browsers allow sound only from a press, so the audio context starts in this handler.
  return (
    <Button look="link" className={styles.tool} onClick={() => setAudio(audio ? null : new AudioContext())}>
      {audio ? 'Mute the trades' : 'Hear the trades'}
    </Button>
  )
}

export function SaveFrame({ stage }: { readonly stage: Stage }) {
  const market = useMarket()
  const save = async () => {
    const { saveFrame } = await import('./frame')
    await saveFrame(stage, market.reading.get(), RECORDED_AT)
  }
  return (
    <Button
      look="link"
      className={styles.tool}
      onClick={() => void save().catch((error: unknown) => report(error, 'landing', true))}
    >
      Save this frame
    </Button>
  )
}
