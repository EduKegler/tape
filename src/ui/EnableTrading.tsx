import type { TradeSession } from '#/trade/hooks'
import { Button } from './primitives'
import { ReadNote, TradeNote } from './TradeNote'

export function EnableTrading({ session }: { session: Extract<TradeSession, { status: 'setup' }> }) {
  const busy = session.progress !== null
  const signingAgain = session.progress === 'confirm-key'
  const current = signingAgain ? 'derive-key' : session.progress
  return (
    <div className="flex flex-col gap-2 rounded-sm border border-rule p-2 text-sm">
      <ol className="flex flex-col gap-1">
        {(session.steps ?? []).map((step) => (
          <li key={step.id} className={`flex items-center gap-2 ${step.done ? 'text-level3' : 'text-level1'}`}>
            {step.done ? (
              <svg aria-hidden viewBox="0 0 12 12" className="size-3 shrink-0 text-level2">
                <path
                  d="M2.5 6.5 5 9l4.5-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <span aria-hidden className="flex w-3 shrink-0 justify-center">
                <span className={`inline-block size-1.5 rounded-sm ${step.id === current ? 'bg-ink' : 'bg-level3'}`} />
              </span>
            )}
            {step.label}
            {step.done && <span className="sr-only">, done</span>}
          </li>
        ))}
        {!session.steps && !session.stepsError && <li className="text-level3">Checking the venue…</li>}
      </ol>
      {session.stepsError && (
        <ReadNote
          what="the setup steps"
          error={session.stepsError}
          onRetry={session.retrySteps}
          busy={session.checking}
        />
      )}
      <p aria-live="polite" className="text-level2 empty:sr-only">
        {signingAgain
          && 'Sign the same request once more, so Tape can check your wallet signs it the same way each time.'}
      </p>
      <Button look="primary" size="lg" disabled={busy || !session.steps} onClick={session.enable}>
        {signingAgain ? 'Sign once more in your wallet…' : busy ? 'Confirm in your wallet…' : 'Enable trading'}
      </Button>
      <TradeNote error={session.error} />
    </div>
  )
}
