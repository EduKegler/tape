import { useState } from 'react'
import { splitMarketKey } from '@tape/core/ids'
import { useFrame, useFrameEffect, useHubStats } from '#/client/hooks'
import { topicKey } from '#/core/topics'
import type { Topic } from '#/core/topics'
import { VENUES } from '#/site'
import { ErrorMark } from './ErrorMark'
import { useNow } from './now'
import { STALE_AFTER_MS, panelState, readErrorText } from './panel-state'
import type { PanelState } from './panel-state'
import { Button } from './primitives'

export function PanelStatus({
  state,
  onRetry,
  announce = true,
}: {
  state: PanelState
  onRetry?: () => void
  announce?: boolean
}) {
  const announced = state.data === 'error' || (announce && state.connection !== 'down')
  const text = state.text && (
    <span
      key={`${state.data} ${state.connection}`}
      className="inline-flex items-center gap-1 motion-safe:animate-fade-in"
    >
      {state.data === 'error' && <ErrorMark className="size-3 shrink-0" />}
      {state.text}
    </span>
  )
  return (
    <span className="flex min-w-0 items-baseline gap-2 text-xs/tight whitespace-nowrap">
      <span
        data-panel-state={state.data}
        data-connection={state.connection}
        className={state.data === 'error' ? 'text-err' : state.data === 'stale' ? 'text-warn' : 'text-level3'}
      >
        <span aria-live="polite">{announced && text}</span>
        {!announced && text}
        {state.age && ` · ${state.age}`}
      </span>
      {state.data === 'error' && onRetry && (
        <Button look="link" onClick={onRetry}>
          Retry
        </Button>
      )}
    </span>
  )
}

export function TopicStatus({
  topic,
  error = null,
  onRetry,
  ageLimit = false,
  announce = false,
}: {
  topic: Topic
  error?: string | null
  onRetry?: () => void
  ageLimit?: boolean
  announce?: boolean
}) {
  const key = topicKey(topic)
  const status = useFrame(topic, (frame) => frame?.status ?? null)
  const [live, setLive] = useState<{ key: string; at: number } | null>(null)
  useFrameEffect(topic, ({ liveAt: at }) => {
    if (at === null) return
    setLive((prev) => (prev?.key === key && at - prev.at < 1000 ? prev : { key, at }))
  })
  const liveAt = live?.key === key ? live.at : null
  const now = useNow(liveAt !== null && (ageLimit || status !== 'live'))
  const stats = useHubStats()
  const sockets = stats?.sockets ?? null
  const source = topic.kind === 'compare' ? 'the venues' : VENUES[splitMarketKey(topic.market).venue].label
  const failedRead =
    topic.kind === 'compare'
      ? undefined
      : (stats?.readErrors ?? []).find((readError) => readError.market === topic.market)
  const state = panelState({
    status,
    liveAt,
    now,
    sockets,
    error,
    readError: failedRead ? readErrorText : null,
    source,
    staleAfterMs: ageLimit ? STALE_AFTER_MS : null,
  })
  return <PanelStatus state={state} onRetry={error ? onRetry : undefined} announce={announce} />
}
