import { describe, expect, it } from 'vitest'
import { TradeFailure } from '@tape/trade/types'
import { FailedAfterApproval, sendFailure } from './deposit-failure'

// EIP-1193 gives 4001 to "User Rejected Request".
const declined = { code: 4001 }

describe('deposit send failure', () => {
  it('reads code 4001 as the trader declining in the wallet', () => {
    expect(sendFailure(declined)).toEqual({ kind: 'wallet-rejected', approved: false })
  })

  it('remembers the approval went through when the deposit after it failed', () => {
    const failure = new FailedAfterApproval('The approval went through, the deposit did not', { cause: declined })
    expect(sendFailure(failure)).toEqual({ kind: 'wallet-rejected', approved: true })
  })

  it('keeps the whole message of a trade failure', () => {
    const failure = new TradeFailure('hyperliquid', { kind: 'rejected', detail: 'no' })
    expect(sendFailure(failure)).toEqual({ kind: 'failed', detail: 'hyperliquid: rejected: no', approved: false })
  })

  it('keeps only the first line of any other error', () => {
    expect(sendFailure(new Error('first line\nsecond line'))).toEqual({
      kind: 'failed',
      detail: 'first line',
      approved: false,
    })
  })
})
