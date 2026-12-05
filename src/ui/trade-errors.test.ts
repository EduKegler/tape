import { describe, expect, it } from 'vitest'
import type { TradeError } from '@tape/trade/types'
import { orderResult, readFailure } from './trade-errors'

const KINDS: Record<TradeError['kind'], true> = {
  'wallet-rejected': true,
  'nondeterministic-wallet': true,
  'needs-setup': true,
  'no-account': true,
  'insufficient-margin': true,
  'invalid-order': true,
  rejected: true,
  'rate-limited': true,
  unsupported: true,
  unreachable: true,
  'unknown-outcome': true,
  unexpected: true,
}

describe('read failure', () => {
  it('never speaks of sending or of an order, whatever the error', () => {
    for (const kind of Object.keys(KINDS) as TradeError['kind'][])
      expect(readFailure({ kind, detail: '' })).not.toMatch(/\b(?:send|sent|order)\b/i)
  })
})

describe('order result', () => {
  const result = (kind: TradeError['kind']) => orderResult({ kind, detail: '' })

  it('never says an order with no answer was not sent, since it may be on the venue', () => {
    expect(result('unknown-outcome')).toBe('No answer')
  })

  it('says not sent when nothing left the browser or nothing reached the venue', () => {
    for (const kind of ['wallet-rejected', 'nondeterministic-wallet', 'unreachable'] as const)
      expect(result(kind)).toBe('Not sent')
  })

  it('says rejected when the venue turned the order down', () => {
    for (const kind of ['rejected', 'invalid-order', 'insufficient-margin', 'rate-limited'] as const)
      expect(result(kind)).toBe('Rejected')
  })
})
