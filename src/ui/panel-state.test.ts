import { describe, expect, it } from 'vitest'
import { hubOffline, panelState, readErrorText, readState } from './panel-state'

const NOW = 1_000_000
const base = {
  status: 'live',
  liveAt: NOW,
  now: NOW,
  sockets: 4,
  error: null,
  readError: null,
  source: 'Hyperliquid',
  staleAfterMs: 15_000,
} as const

describe('panel state', () => {
  it('shows nothing beside live data on an open socket', () => {
    expect(panelState(base)).toEqual({ data: 'live', connection: 'connected', text: null })
  })

  it('says it is loading before the first frame on an open socket', () => {
    expect(panelState({ ...base, status: null, liveAt: null })).toEqual({
      data: 'empty',
      connection: 'connected',
      text: 'Loading…',
    })
  })

  it('keeps old data readable with its age while the socket reconnects', () => {
    expect(panelState({ ...base, status: 'stale', liveAt: NOW - 12_000 })).toEqual({
      data: 'stale',
      connection: 'reconnecting',
      text: 'Reconnecting · 12 s old',
    })
  })

  it('names the venue it waits for when nothing arrived and the socket reconnects', () => {
    expect(panelState({ ...base, status: 'stale', liveAt: null })).toEqual({
      data: 'empty',
      connection: 'reconnecting',
      text: 'Waiting for Hyperliquid',
    })
  })

  it('says offline with the age when the hub has no socket open', () => {
    expect(panelState({ ...base, status: 'stale', liveAt: NOW - 40_000, sockets: 0 })).toEqual({
      data: 'stale',
      connection: 'down',
      text: 'Offline · 40 s old',
    })
  })

  it('reads a resync after live data as reconnecting', () => {
    expect(panelState({ ...base, status: 'syncing', liveAt: NOW - 3_000 })).toMatchObject({
      data: 'stale',
      connection: 'reconnecting',
    })
  })

  it('turns stale on an open socket once the last frame is older than the limit', () => {
    expect(panelState({ ...base, liveAt: NOW - 15_001 })).toEqual({
      data: 'stale',
      connection: 'connected',
      text: 'No updates · 15 s old',
    })
    expect(panelState({ ...base, liveAt: NOW - 15_000 }).data).toBe('live')
  })

  it('never turns stale by age when the panel has no age limit', () => {
    expect(panelState({ ...base, liveAt: NOW - 600_000, staleAfterMs: null }).data).toBe('live')
  })

  it('counts minutes past two minutes', () => {
    expect(panelState({ ...base, status: 'stale', liveAt: NOW - 180_000 }).text).toBe('Reconnecting · 3 min old')
  })

  it('puts a read error ahead of every other state', () => {
    expect(panelState({ ...base, status: 'stale', liveAt: null, error: 'Could not load history.' })).toEqual({
      data: 'error',
      connection: 'reconnecting',
      text: 'Could not load history.',
    })
  })
})

describe('hub read error', () => {
  const READ_ERROR = 'Read failed'

  it('says the read failed instead of loading when the panel has nothing to show', () => {
    expect(panelState({ ...base, status: null, liveAt: null, readError: READ_ERROR })).toEqual({
      data: 'error',
      connection: 'connected',
      text: READ_ERROR,
    })
  })

  it('keeps showing old data with its state when a read fails after it', () => {
    expect(panelState({ ...base, status: 'stale', liveAt: NOW - 12_000, readError: READ_ERROR })).toEqual({
      data: 'stale',
      connection: 'reconnecting',
      text: 'Reconnecting · 12 s old',
    })
  })

  it("puts the page's own read error, which has a retry, ahead of the hub's", () => {
    expect(
      panelState({ ...base, status: null, liveAt: null, error: 'Could not load history.', readError: READ_ERROR }),
    ).toMatchObject({ data: 'error', text: 'Could not load history.' })
  })

  it('says only that the read failed, short enough for the narrowest panel status', () => {
    expect(readErrorText).toBe(READ_ERROR)
  })
})

describe('read state', () => {
  const READ_AT = Date.UTC(2026, 10, 2, 14, 3, 12)

  it('says it is loading before the first read', () => {
    expect(readState({ readAt: null, reading: true, now: READ_AT })).toEqual({
      data: 'empty',
      connection: 'connected',
      text: 'Loading…',
    })
  })

  it('says nothing when there is nothing to read', () => {
    expect(readState({ readAt: null, reading: false, now: READ_AT })).toMatchObject({ data: 'empty', text: null })
  })

  it('shows the UTC time of a settled read', () => {
    expect(readState({ readAt: READ_AT, reading: false, now: READ_AT + 70_000 })).toEqual({
      data: 'live',
      connection: 'connected',
      text: 'Read 14:03:12 UTC',
    })
  })

  it('keeps the old read readable as stale, with its age, while it reads again', () => {
    expect(readState({ readAt: READ_AT, reading: true, now: READ_AT + 70_000 })).toEqual({
      data: 'stale',
      connection: 'connected',
      text: 'Reading… · 70 s old',
    })
  })

  it('marks the last good read stale, with its time and age, once a read again fails', () => {
    expect(readState({ readAt: READ_AT, reading: false, failed: true, now: READ_AT + 25_000 })).toEqual({
      data: 'stale',
      connection: 'connected',
      text: 'Read 14:03:12 UTC · 25 s old',
    })
  })
})

describe('hubOffline', () => {
  it('says offline only when a venue has a stream to open and no socket is open', () => {
    expect(hubOffline({ sockets: 0, wantedVenues: 0 })).toBe(false)
    expect(hubOffline({ sockets: 0, wantedVenues: 2 })).toBe(true)
    expect(hubOffline({ sockets: 3, wantedVenues: 4 })).toBe(false)
    expect(hubOffline(null)).toBe(false)
  })
})
