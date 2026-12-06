import { useEffect, useState } from 'react'
import { encode } from 'uqr'
import { ErrorMark } from '#/ui/ErrorMark'
import { Button, LiveSlot } from '#/ui/primitives'

const REVEAL_MS = 300
const COPIED_MS = 2000

type PairingMessage = { type: string; data?: unknown }
type MessageEmitter = {
  on: (event: 'message', listener: (message: PairingMessage) => void) => void
  off: (event: 'message', listener: (message: PairingMessage) => void) => void
}

export function PairingQr({
  connector,
  onBack,
}: {
  connector: { readonly emitter: MessageEmitter }
  onBack: () => void
}) {
  const [uri, setUri] = useState<string | null>(null)
  const [copy, setCopy] = useState<'idle' | 'copied' | 'refused'>('idle')
  useEffect(() => {
    if (copy !== 'copied') return
    const timer = setTimeout(() => setCopy('idle'), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copy])
  useEffect(() => {
    const onMessage = ({ type, data }: PairingMessage) => {
      if (type === 'display_uri') setUri(String(data))
    }
    connector.emitter.on('message', onMessage)
    return () => connector.emitter.off('message', onMessage)
  }, [connector])

  return (
    <>
      <div className="grid justify-items-center gap-3">
        <div className="relative rounded-lg bg-surface p-2.5">
          {uri ? (
            <>
              <Qr text={uri} />
              <span
                aria-hidden
                className="absolute inset-x-2.5 top-2.5 hidden h-1 bg-linear-to-r from-transparent via-accent to-transparent opacity-80 motion-safe:block motion-safe:animate-scan"
              />
            </>
          ) : (
            <p className="grid size-72 place-items-center text-level3">Opening a pairing link…</p>
          )}
        </div>
        <p className="text-center text-level2">Open a phone wallet that supports WalletConnect and scan.</p>
      </div>
      <div className="mt-5 flex gap-2">
        <Button look="secondary-raised" size="lg" className="flex-1" data-focus onClick={onBack}>
          Back
        </Button>
        <Button
          look="secondary-raised"
          size="lg"
          className="flex-1"
          disabled={!uri}
          onClick={() =>
            uri
            && void navigator.clipboard.writeText(uri).then(
              () => setCopy('copied'),
              () => setCopy('refused'),
            )
          }
        >
          {copy === 'copied' ? 'Link copied' : 'Copy link'}
        </Button>
      </div>
      <LiveSlot className="sr-only">{copy === 'copied' && 'Link copied'}</LiveSlot>
      {copy === 'refused' && (
        <p role="alert" className="mt-3 flex gap-1.5 text-level1">
          <ErrorMark />
          <span className="min-w-0">Could not copy the link. Scan the code instead.</span>
        </p>
      )}
    </>
  )
}

function Qr({ text }: { text: string }) {
  const { size, data } = encode(text, { border: 2 })
  const middle = (size - 1) / 2
  const reach = Math.hypot(middle, middle)
  const modules = data.flatMap((row, top) =>
    row.flatMap((dark, left) =>
      dark ? [{ left, top, delay: Math.round((Math.hypot(left - middle, top - middle) / reach) * REVEAL_MS) }] : [],
    ),
  )
  return (
    <svg
      role="img"
      aria-label="WalletConnect pairing QR code"
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="block size-72 rounded-sm bg-accent fill-ink-contrast"
    >
      {modules.map(({ left, top, delay }) => (
        <rect
          key={`${left}:${top}`}
          x={left}
          y={top}
          width="1"
          height="1"
          className="origin-center transform-fill motion-safe:animate-module"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </svg>
  )
}
