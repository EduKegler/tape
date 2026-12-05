import { UserRejectedRequestError } from 'viem'
import { isRecord } from '@tape/core/json'
import { TradeFailure } from '@tape/trade/types'
import type { TradeVenueId } from '@tape/trade/types'
import { rejectionMessage } from '@tape/trade/wallet'
import { report } from '#/analytics/track'

export async function guard<T>(venue: TradeVenueId, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof TradeFailure) throw error
    if (isRecord(error) && error.code === UserRejectedRequestError.code)
      throw new TradeFailure(venue, { kind: 'wallet-rejected' })
    report(error, 'trade', true)
    throw new TradeFailure(venue, { kind: 'unexpected', detail: rejectionMessage(error) })
  }
}
