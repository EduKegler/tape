import type { HubStats } from '#/core/protocol'
import type { FrameStatus } from '#/core/topics'

type DataState = 'live' | 'stale' | 'empty' | 'error'
type Connection = 'connected' | 'reconnecting' | 'down'

export interface PanelState {
  readonly data: DataState
  readonly connection: Connection
  readonly text: string | null
  readonly age: string | null
}

export const STALE_AFTER_MS = 15_000

function ageText(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return seconds < 120 ? `${seconds} s old` : `${Math.round(seconds / 60)} min old`
}

const CONNECTION_WORD: Record<Connection, string> = {
  connected: 'No updates',
  reconnecting: 'Reconnecting',
  down: 'Offline',
}

export function panelState({
  status,
  liveAt,
  now,
  sockets,
  error,
  readError,
  source,
  staleAfterMs,
}: {
  status: FrameStatus | null
  liveAt: number | null
  now: number
  sockets: number | null
  error: string | null
  readError: string | null
  source: string
  staleAfterMs: number | null
}): PanelState {
  const connection: Connection =
    status === 'stale' && sockets === 0
      ? 'down'
      : status === 'stale' || (status === 'syncing' && liveAt !== null)
        ? 'reconnecting'
        : 'connected'
  if (error) return { data: 'error', connection, text: error, age: null }
  if (liveAt === null && readError) return { data: 'error', connection, text: readError, age: null }
  if (liveAt === null)
    return {
      data: 'empty',
      connection,
      text: connection === 'connected' ? 'Loading…' : `Waiting for ${source}`,
      age: null,
    }
  const quiet = staleAfterMs !== null && now - liveAt > staleAfterMs
  if (connection === 'connected' && !quiet) return { data: 'live', connection, text: null, age: null }
  return { data: 'stale', connection, text: CONNECTION_WORD[connection], age: ageText(now - liveAt) }
}

export function readState({
  readAt,
  reading,
  failed = false,
  now,
}: {
  readAt: number | null
  reading: boolean
  failed?: boolean
  now: number
}): PanelState {
  if (readAt === null) return { data: 'empty', connection: 'connected', text: reading ? 'Loading…' : null, age: null }
  if (reading) return { data: 'stale', connection: 'connected', text: 'Reading…', age: ageText(now - readAt) }
  const readTime = `Read ${new Date(readAt).toISOString().slice(11, 19)} UTC`
  if (failed) return { data: 'stale', connection: 'connected', text: readTime, age: ageText(now - readAt) }
  return { data: 'live', connection: 'connected', text: readTime, age: null }
}

export function hubOffline(stats: Pick<HubStats, 'sockets' | 'wantedVenues'> | null): boolean {
  return stats !== null && stats.wantedVenues > 0 && stats.sockets === 0
}

export const readErrorText = 'Read failed'
