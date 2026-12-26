import { describe, expect, it, vi } from 'vitest'
import { createClicks } from './sound'

vi.stubGlobal('document', { hidden: false })

function listen() {
  const heard: { hz: number; loud: number }[] = []
  const clock = { currentTime: 0 }
  const audio = Object.assign(clock, {
    destination: {},
    close: () => Promise.resolve(),
    createGain: () => ({
      gain: {
        setValueAtTime: (loud: number) => heard.push({ hz: 0, loud }),
        exponentialRampToValueAtTime: () => {},
      },
      connect: () => {},
    }),
    createOscillator: () => {
      const frequency = { value: 0 }
      return {
        type: 'sine',
        frequency,
        connect: (next: unknown) => next,
        start: () => (heard.at(-1)!.hz = frequency.value),
        stop: () => {},
      }
    },
  })
  return { heard, clock, clicks: createClicks(audio as unknown as AudioContext) }
}

const trade = (usd: number, isBuy = true) => ({ venue: 'binance' as const, price: 50_000, usd, isBuy })

describe('the sound of a trade', () => {
  it('is higher for a buy and louder with its size', () => {
    const { heard, clock, clicks } = listen()
    for (const next of [trade(1_000), trade(1_000, false), trade(900_000)]) {
      clicks.play([next])
      clock.currentTime += 1
    }
    const [buy, sell, large] = heard
    expect(buy!.hz).toBeGreaterThan(sell!.hz)
    expect(large!.loud).toBeGreaterThan(buy!.loud)
  })

  it('leaves out small trades and those that come too close together', () => {
    const { heard, clicks } = listen()
    clicks.play([trade(100), trade(5_000), trade(5_000)])
    expect(heard).toHaveLength(1)
  })
})
