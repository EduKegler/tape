import { describe, expect, it } from 'vitest'
import type { TradeError } from '@tape/trade/types'
import type { WithdrawVenue } from '@tape/trade/withdraw'
import { issueText, sendErrorText } from './withdraw-text'

const unused = () => Promise.reject(new Error('not called by the texts'))
const venue: WithdrawVenue = {
  source: 'Hyperliquid perps',
  chainId: { mainnet: 42161, testnet: 421614 },
  hops: [],
  fee: 1_000_000n,
  eta: 0,
  pollEvery: 0,
  check: () => ({ label: '', url: '' }),
  withdraw: unused,
  progress: unused,
}
const sendError = (kind: TradeError['kind']) => sendErrorText({ kind, detail: '' }, venue)

describe('withdraw send error', () => {
  it('says a withdrawal with no answer may have gone through, and never that nothing was sent', () => {
    expect(sendError('unknown-outcome')).toMatch(/may have gone through/)
    expect(sendError('unknown-outcome')).not.toMatch(/Nothing was sent|stayed/)
  })

  it('says nothing was sent when the request never reached the venue', () => {
    for (const kind of ['wallet-rejected', 'nondeterministic-wallet', 'unreachable', 'unexpected'] as const)
      expect(sendError(kind)).toMatch(/Nothing was sent\./)
  })

  it('says the USDC stayed with the venue that refused it', () => {
    const refusals = [
      'needs-setup',
      'no-account',
      'insufficient-margin',
      'invalid-order',
      'rejected',
      'rate-limited',
      'unsupported',
    ] as const
    for (const kind of refusals) {
      expect(sendError(kind)).toMatch(/stayed in the account/)
      expect(sendError(kind)).toContain(venue.source)
    }
  })
})

describe('withdraw issue', () => {
  // USDC has 6 decimals: 1,000,000 base units are 1 USDC and 50,000,000 are 50.
  it('names the fee in USDC', () => {
    expect(issueText({ kind: 'not-above-fee', fee: 1_000_000n }, venue)).toContain('1 USDC')
  })

  it('names what the venue has free in USDC', () => {
    const text = issueText({ kind: 'over-available', available: 50_000_000n }, venue)
    expect(text).toContain('50 USDC')
    expect(text).toContain(venue.source)
  })
})
