import type { DepositVenue } from '@tape/trade/deposit'
import { failed } from '#/trade/deposit-trail'
import type { Followed } from '#/trade/deposit-trail'

export function afterText({ status }: Followed, venue: DepositVenue): string {
  if (status.stage === 'credited') return 'This slip is your receipt.'
  if (status.stage === 'unresolved')
    return 'Keep this slip. The transaction hash on it is what the venue’s support needs.'
  if (failed(status)) return 'Nothing was deposited.'
  return `You can close this and keep trading. The deposit goes on, and its slip waits beside Deposit in Account until ${venue.destination} credits it.`
}
