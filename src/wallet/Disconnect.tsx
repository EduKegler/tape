import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { useDisconnect } from 'wagmi'
import type { Connector } from 'wagmi'
import { ErrorMark } from '#/ui/ErrorMark'
import { shortAddress } from '#/ui/format'
import { Button, Popover } from '#/ui/primitives'
import { WalletTile } from './Connect'
import { fade, foldInto, growFrom, nextFrame, reducedMotion } from './motion'

export interface Held {
  readonly opener: HTMLElement
  readonly address: string
  readonly connector: Connector
}

export function Disconnect({
  open,
  held,
  anchor,
  onClosed,
}: {
  open: boolean
  held: Held | null
  anchor: HTMLElement | null
  onClosed: () => void
}) {
  const layer = useRef<HTMLDivElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const [failed, setFailed] = useState(false)
  const { mutateAsync: disconnect } = useDisconnect()
  const parts = () => ({ layer: layer.current, backdrop: backdrop.current, body: body.current })

  const finish = async (leave: () => Promise<boolean>) => {
    if (busy.current) return
    busy.current = true
    try {
      if (await leave()) onClosed()
    } finally {
      busy.current = false
    }
  }
  const stay = () =>
    finish(async () => {
      setFailed(false)
      await foldInto(parts(), held?.opener.isConnected ? held.opener.getBoundingClientRect() : null)
      return true
    })
  const leave = () =>
    finish(async () => {
      const duration = reducedMotion() ? 100 : 160
      setFailed(false)
      void fade(backdrop.current, 0, duration)
      await fade(layer.current?.parentElement ?? null, 0, duration)
      try {
        await disconnect()
      } catch {
        void fade(backdrop.current, 1, duration)
        await fade(layer.current?.parentElement ?? null, 1, duration)
        setFailed(true)
        return false
      }
      await nextFrame()
      return true
    })

  return (
    <Popover
      open={open}
      onClose={() => void stay()}
      anchor={anchor}
      title="Disconnect this wallet?"
      size="sm"
      layerRef={layer}
      backdropRef={backdrop}
      bodyRef={body}
      initialFocus={() => body.current?.querySelector<HTMLElement>('[data-focus]') ?? null}
      finalFocus={() =>
        held?.opener.isConnected
          ? held.opener
          : (anchor?.querySelector<HTMLElement>('[aria-haspopup="dialog"]') ?? null)
      }
    >
      {held && (
        <Body
          held={held}
          failed={failed}
          onMount={() => void growFrom(parts(), held.opener.getBoundingClientRect())}
          onStay={() => void stay()}
          onLeave={() => void leave()}
        />
      )}
    </Popover>
  )
}

function Body({
  held,
  failed,
  onMount,
  onStay,
  onLeave,
}: {
  held: Held
  failed: boolean
  onMount: () => void
  onStay: () => void
  onLeave: () => void
}) {
  const mount = useEffectEvent(onMount)
  useLayoutEffect(() => {
    // React attaches the Popover's refs after this child's layout effect, so the morph reads them a microtask later.
    queueMicrotask(() => mount())
  }, [])
  return (
    <>
      <div data-stagger className="flex items-center gap-3 rounded-lg bg-option p-3">
        <WalletTile connector={held.connector} className="size-8 rounded-md" />
        <div className="min-w-0">
          <p className="truncate font-medium text-level1">{held.connector.name}</p>
          <p className="num text-level2" title={held.address}>
            {shortAddress(held.address)}
          </p>
        </div>
      </div>
      {failed && (
        <p role="alert" className="mt-3 flex gap-1.5 text-level1">
          <ErrorMark />
          <span className="min-w-0">
            Tape could not disconnect {held.connector.name}. Try again, or disconnect it in the wallet.
          </span>
        </p>
      )}
      <div data-stagger className="mt-4 flex gap-2">
        <Button look="secondary-raised" size="md" className="flex-1" onClick={onStay}>
          Stay connected
        </Button>
        <Button look="primary" size="md" className="flex-1" data-focus onClick={onLeave}>
          Disconnect
        </Button>
      </div>
    </>
  )
}
