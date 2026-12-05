import { describe, expect, it, vi } from 'vitest'
import { TradeFailure } from '@tape/trade/types'
import { report } from '#/analytics/track'
import { guard } from './guard'

// The real reporter reads location.origin, which Node does not have.
vi.mock(import('#/analytics/track'), () => ({ report: vi.fn() }))

describe('guard', () => {
  it('passes on what the run resolves to', async () => {
    await expect(guard('hyperliquid', () => Promise.resolve(42))).resolves.toBe(42)
  })

  it('passes on a trade failure as it came', async () => {
    const failure = new TradeFailure('hyperliquid', { kind: 'rejected', detail: 'x' })
    await expect(guard('hyperliquid', () => Promise.reject(failure))).rejects.toBe(failure)
  })

  it('reads code 4001 as the trader declining in the wallet', async () => {
    // EIP-1193 gives 4001 to "User Rejected Request".
    const declined = Object.assign(new Error('User rejected the request.'), { code: 4001 })
    const failure = await guard('hyperliquid', () => Promise.reject(declined)).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(TradeFailure)
    expect(failure).toHaveProperty('error.kind', 'wallet-rejected')
  })

  it('reports anything else and fails it as unexpected', async () => {
    const boom = new Error('boom')
    const failure = await guard('hyperliquid', () => Promise.reject(boom)).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(TradeFailure)
    expect(failure).toHaveProperty('error', { kind: 'unexpected', detail: 'boom' })
    expect(report).toHaveBeenCalledWith(boom, 'trade', true)
  })
})
