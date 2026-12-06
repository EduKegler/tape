import { useState } from 'react'
import { Button } from './primitives'
import { HOLDS, PHASE_LABEL, phaseOf } from './ticket-phase'
import type { LastCommand, Phase } from './ticket-phase'

/** The ticket's hold for a panel's send: `draft` names what the trader has typed, `sending` an account write on its way. */
export function useHeldSend(last: LastCommand, sending: boolean, draft: string) {
  const [sent, setSent] = useState<string | null>(null)
  const phase = phaseOf(last, sending, sent, draft)
  return {
    phase,
    markSent: (went: boolean) => {
      if (went) setSent(draft)
    },
  }
}

/** A panel's send button that holds as the ticket does while a write with no answer is looked up. */
export function HeldSendButton({
  phase,
  look,
  label,
  disabled,
  onSend,
  onAskAgain,
}: {
  phase: Phase
  look: 'primary' | 'bid' | 'ask'
  label: string
  disabled: boolean
  onSend: () => void
  onAskAgain: (() => void) | null
}) {
  if (phase === 'unanswered')
    return (
      <Button
        look="secondary"
        size="tall"
        className="w-full"
        focusableWhenDisabled
        disabled={!onAskAgain}
        onClick={onAskAgain ?? undefined}
      >
        Ask again
      </Button>
    )
  if (phase === 'resend')
    return (
      <Button
        look="secondary"
        size="tall"
        className="w-full"
        focusableWhenDisabled
        disabled={disabled}
        onClick={onSend}
      >
        Send again: {label}
      </Button>
    )
  return (
    <Button
      look={look}
      size="tall"
      className="w-full"
      focusableWhenDisabled
      disabled={disabled || HOLDS.has(phase)}
      onClick={() => {
        if (!HOLDS.has(phase)) onSend()
      }}
    >
      {PHASE_LABEL[phase] ?? label}
    </Button>
  )
}
