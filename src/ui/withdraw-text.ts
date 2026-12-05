import { formatUnits } from 'viem'
import { USDC_DECIMALS } from '@tape/trade/deposit'
import type { TradeError } from '@tape/trade/types'
import type { WithdrawIssue, WithdrawVenue } from '@tape/trade/withdraw'

export const usdc = (units: bigint) => formatUnits(units, USDC_DECIMALS)

export function issueText(issue: WithdrawIssue, venue: WithdrawVenue): string {
  switch (issue.kind) {
    case 'not-above-fee':
      return `The fee is ${usdc(issue.fee)} USDC. Withdraw more than that.`
    case 'over-available':
      return `${venue.source} has ${usdc(issue.available)} USDC free to withdraw.`
  }
}

export function sendErrorText(error: TradeError, venue: WithdrawVenue): string {
  switch (error.kind) {
    case 'wallet-rejected':
      return 'You declined in the wallet. Nothing was sent.'
    case 'nondeterministic-wallet':
      return 'Your wallet signed the same request two different ways. Nothing was sent.'
    case 'unreachable':
      return `Could not reach ${venue.source}. Nothing was sent.`
    case 'unexpected':
      return 'Something went wrong in Tape. Nothing was sent.'
    case 'unknown-outcome':
      return 'No answer came back, so the withdrawal may have gone through.'
    case 'needs-setup':
    case 'no-account':
    case 'insufficient-margin':
    case 'invalid-order':
    case 'rejected':
    case 'rate-limited':
    case 'unsupported':
      return `${venue.source} refused it. The USDC stayed in the account.`
  }
}
