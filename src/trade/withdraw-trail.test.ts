import { describe, expect, it } from 'vitest'
import { FOLLOW_FOR_MS } from './deposit-trail'
import type { WithdrawalRecord } from './vault'
import { followed } from './withdraw-trail'

const SENT = 1_700_000_000_000
const MINUTE = 60_000

const record = (patch: Partial<WithdrawalRecord> = {}): WithdrawalRecord => ({
  amount: 10_000_000n,
  nonce: SENT,
  sentAt: SENT,
  before: 50_000_000n,
  outcome: null,
  ...patch,
})

describe('followed', () => {
  it('follows an unsent withdrawal for a day after the send, and a sent one no more', () => {
    expect(followed(record(), SENT + FOLLOW_FOR_MS - 1)).toBe(true)
    expect(followed(record(), SENT + FOLLOW_FOR_MS)).toBe(false)
    expect(
      followed(record({ outcome: { stage: 'finalized', received: 9_000_000n, at: SENT + 4 * MINUTE } }), SENT + MINUTE),
    ).toBe(false)
  })
})
