import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { waitForFiles } from './wait-for-files.ts'

const MINUTE = 60_000

describe('waitForFiles', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const wait = async (statusAt: (file: string, elapsed: number) => number | Error) => {
    const startedAt = Date.now()
    const done = waitForFiles(['a.js', 'b.js'], {
      log: () => {},
      async statusOf(file) {
        const answer = statusAt(file, Date.now() - startedAt)
        if (answer instanceof Error) throw answer
        return answer
      },
    }).then((ready) => ({ ready, after: Date.now() - startedAt }))
    await vi.advanceTimersByTimeAsync(10 * MINUTE)
    return done
  }

  it('says yes only after two minutes of nothing but 200', async () => {
    expect(await wait(() => 200)).toEqual({ ready: true, after: 2 * MINUTE })
  })

  it('starts the two minutes again when one file is missing once', async () => {
    const answer = await wait((file, elapsed) => (file === 'b.js' && elapsed === MINUTE ? 404 : 200))
    expect(answer).toEqual({ ready: true, after: 3 * MINUTE + 10_000 })
  })

  it('counts a request with no answer as a miss', async () => {
    const answer = await wait((_, elapsed) => (elapsed === 0 ? new Error('no route') : 200))
    expect(answer).toEqual({ ready: true, after: 2 * MINUTE + 10_000 })
  })

  it('gives up after six minutes', async () => {
    expect(await wait((file) => (file === 'b.js' ? 404 : 200))).toEqual({ ready: false, after: 6 * MINUTE })
  })
})
