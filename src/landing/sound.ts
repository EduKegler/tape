import { heightOf } from './machine/books'
import type { VenueTrade } from './market'

const BUY_HZ = 1320
const SELL_HZ = 620
const QUIETEST_USD = 500
/** Closer than this, clicks blur into a buzz. */
const APART_SECONDS = 0.03

export interface Clicks {
  readonly play: (trades: readonly VenueTrade[]) => void
  readonly close: () => void
}

/** One click a trade: higher for a buy, lower for a sell, louder and longer with its size. */
export function createClicks(audio: AudioContext): Clicks {
  let last = -Infinity
  return {
    play(trades) {
      for (const { usd, isBuy } of trades) {
        const now = audio.currentTime
        if (document.hidden || usd < QUIETEST_USD || now - last < APART_SECONDS) continue
        last = now
        const size = heightOf(usd)
        const tone = audio.createOscillator()
        const gain = audio.createGain()
        tone.type = 'triangle'
        tone.frequency.value = isBuy ? BUY_HZ : SELL_HZ
        gain.gain.setValueAtTime(0.02 + size * 0.16, now)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05 + size * 0.18)
        tone.connect(gain).connect(audio.destination)
        tone.start()
        tone.stop(now + 0.3)
      }
    },
    close: () => void audio.close(),
  }
}
