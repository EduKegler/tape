import { FOLLOW_FOR_MS } from './deposit-trail'
import type { WithdrawalRecord } from './vault'

export const followed = (record: WithdrawalRecord, now: number) =>
  record.outcome === null && now - record.sentAt < FOLLOW_FOR_MS

export const FOLLOW_FOR_HOURS = FOLLOW_FOR_MS / 3_600_000
