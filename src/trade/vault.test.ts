import { describe, expect, it } from 'vitest'
import { parseDeposits, parseWithdrawal } from './vault'

const HASH = `0x${'a'.repeat(64)}`

describe('parseDeposits', () => {
  it('reads a record stored before Tape kept the confirmation time and the seen mark', () => {
    const stored = [
      {
        chainId: 421614,
        amount: '25000000',
        fee: { expected: '0', max: '0' },
        message: null,
        hash: HASH,
        replacement: null,
        sentAt: 1_700_000_000_000,
        gasPaid: '21000',
        outcome: null,
      },
    ]
    expect(parseDeposits(JSON.stringify(stored))).toEqual([
      {
        chainId: 421614,
        amount: 25_000_000n,
        fee: { expected: 0n, max: 0n },
        message: null,
        hash: HASH,
        replacement: null,
        sentAt: 1_700_000_000_000,
        gasPaid: 21_000n,
        confirmedAt: null,
        outcome: null,
        seen: true,
      },
    ])
  })
})

describe('parseWithdrawal', () => {
  it('reads a stored withdrawal back with its amounts as bigints', () => {
    expect(
      parseWithdrawal('{"amount":"10000000","nonce":1793593820807,"sentAt":1793593820900,"before":"50000000"}'),
    ).toEqual({
      amount: 10_000_000n,
      nonce: 1_793_593_820_807,
      sentAt: 1_793_593_820_900,
      before: 50_000_000n,
      outcome: null,
    })
  })

  it('reads back what the venue sent, so the receipt stays after Tape stops looking', () => {
    expect(
      parseWithdrawal(
        '{"amount":"10000000","nonce":1793593820807,"sentAt":1793593820900,"before":"50000000","outcome":{"stage":"finalized","received":"9000000","at":1793594060807}}',
      ),
    ).toEqual({
      amount: 10_000_000n,
      nonce: 1_793_593_820_807,
      sentAt: 1_793_593_820_900,
      before: 50_000_000n,
      outcome: { stage: 'finalized', received: 9_000_000n, at: 1_793_594_060_807 },
    })
  })

  it('reads nothing stored as no withdrawal', () => {
    expect(parseWithdrawal(null)).toBeNull()
  })

  it('reads a malformed record as no withdrawal', () => {
    expect(parseWithdrawal('{"amount":"ten","nonce":1}')).toBeNull()
  })
})
