import type { Command, OrderLookup, TradeError } from '@tape/trade/types'

export type Phase = 'idle' | 'sending' | 'checking' | 'found' | 'unanswered' | 'resend'
export const HOLDS: ReadonlySet<Phase> = new Set(['sending', 'checking', 'found', 'unanswered'])
export const PHASE_LABEL: Partial<Record<Phase, string>> = {
  sending: 'Sending…',
  checking: 'Checking the venue…',
  found: 'The venue has this order',
}

export type LastCommand = {
  readonly pending: boolean
  readonly command: { readonly kind: Command['kind'] } | null
  readonly error: { readonly kind: TradeError['kind'] } | null
  readonly lookup: { readonly result: OrderLookup | null; readonly pending: boolean } | null
}

export function phaseOf(last: LastCommand, placing: boolean, sent: string | null, draft: string): Phase {
  if (placing || last.pending) return 'sending'
  if (last.error?.kind !== 'unknown-outcome') return 'idle'
  if (last.command?.kind !== 'place' && !last.lookup) return 'idle'
  if (last.lookup?.pending) return 'checking'
  if (sent !== draft) return 'idle'
  const result = last.lookup?.result
  if (result?.kind === 'found') return 'found'
  if (result?.kind === 'absent' && !result.mayLag) return 'resend'
  return 'unanswered'
}
