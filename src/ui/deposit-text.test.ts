import { describe, expect, it } from 'vitest'
import type { DepositVenue } from '@tape/trade/deposit'
import type { DepositStatus } from '#/trade/deposit-trail'
import { afterText } from './deposit-text'

const venue: DepositVenue = { destination: 'Hyperliquid perps', routes: () => [] }
const after = (status: DepositStatus) => afterText({ status, late: false }, venue)

describe('deposit after text', () => {
  it('keeps the slip of a credited deposit as a receipt, with nothing left to follow', () => {
    expect(after({ stage: 'credited', amount: 25_000_000n, at: 0, receipt: '0xbeef' })).not.toMatch(
      /close this and keep trading/,
    )
  })

  it('says nothing was deposited when the transaction reverted or was replaced', () => {
    expect(after({ stage: 'reverted' })).toMatch(/Nothing was deposited/)
    expect(after({ stage: 'replaced' })).toMatch(/Nothing was deposited/)
  })

  it('points support at the transaction hash when the outcome is unknown', () => {
    const check = { label: '', url: '' }
    expect(after({ stage: 'unresolved', detail: '', check })).toMatch(/transaction hash.*support/)
  })

  it('names the venue still to credit a deposit on its way, and never says nothing was deposited', () => {
    for (const status of [{ stage: 'confirming' }, { stage: 'relaying', detail: '' }] as const) {
      expect(after(status)).toContain(venue.destination)
      expect(after(status)).not.toMatch(/Nothing was deposited/)
    }
  })
})
