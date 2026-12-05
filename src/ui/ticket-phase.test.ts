import { describe, expect, it } from 'vitest'
import { HOLDS, phaseOf } from './ticket-phase'
import type { LastCommand } from './ticket-phase'

const draft = 'buy 0.002 BTC at 70000'

function timedOutPlace(lookup: LastCommand['lookup']): LastCommand {
  return { pending: false, command: { kind: 'place' }, error: { kind: 'unknown-outcome' }, lookup }
}

const failedLookup = { result: null, error: { kind: 'unreachable', detail: '' }, pending: false } as const

describe('ticket phase after a send', () => {
  it('holds while the send is on its way', () => {
    expect(phaseOf({ pending: true, command: { kind: 'place' }, error: null, lookup: null }, draft, draft)).toBe(
      'sending',
    )
  })

  it('leaves the ticket alone after a cancel with no answer', () => {
    const cancel: LastCommand = {
      pending: false,
      command: { kind: 'cancel' },
      error: { kind: 'unknown-outcome' },
      lookup: null,
    }
    expect(phaseOf(cancel, draft, draft)).toBe('idle')
  })

  it('holds while the venue is being asked', () => {
    expect(phaseOf(timedOutPlace({ result: null, pending: true }), draft, draft)).toBe('checking')
  })

  it('holds the resend when the venue could not be asked', () => {
    expect(phaseOf(timedOutPlace(failedLookup), draft, draft)).toBe('unanswered')
    expect(HOLDS.has('unanswered')).toBe(true)
  })

  it('holds the resend when the venue answered from a copy that may lag', () => {
    const lagging = { kind: 'absent', detail: 'x', mayLag: true } as const
    expect(phaseOf(timedOutPlace({ result: lagging, pending: false }), draft, draft)).toBe('unanswered')
  })

  it('offers a resend once the venue says for sure it lacks the order', () => {
    const sure = { kind: 'absent', detail: 'x', mayLag: false } as const
    expect(phaseOf(timedOutPlace({ result: sure, pending: false }), draft, draft)).toBe('resend')
  })

  it('holds for good when the venue has the order', () => {
    const found = { kind: 'found', detail: 'x' } as const
    expect(phaseOf(timedOutPlace({ result: found, pending: false }), draft, draft)).toBe('found')
  })

  it('sends normally once the trader changes the order', () => {
    expect(phaseOf(timedOutPlace(failedLookup), draft, 'buy 0.003 BTC at 70000')).toBe('idle')
  })

  it('holds the resend when no lookup is known', () => {
    expect(phaseOf(timedOutPlace(null), draft, draft)).toBe('unanswered')
  })
})
