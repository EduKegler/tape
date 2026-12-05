import { UserRejectedRequestError } from 'viem'
import { isRecord } from '@tape/core/json'
import { TradeFailure } from '@tape/trade/types'
import { rejectionMessage } from '@tape/trade/wallet'

export type SendFailure = (
  { readonly kind: 'wallet-rejected' } | { readonly kind: 'failed'; readonly detail: string }
) & { readonly approved: boolean }

export class FailedAfterApproval extends Error {}

export function sendFailure(error: unknown): SendFailure {
  const approved = error instanceof FailedAfterApproval
  const cause = approved ? error.cause : error
  if (isRecord(cause) && cause.code === UserRejectedRequestError.code) return { kind: 'wallet-rejected', approved }
  if (cause instanceof TradeFailure) return { kind: 'failed', detail: cause.message, approved }
  return { kind: 'failed', detail: rejectionMessage(cause).split('\n')[0]!, approved }
}
