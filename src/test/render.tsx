import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from 'vitest-browser-react'
import { toTabId } from '@tape/core/ids'
import { HubContext } from '#/client/hooks'
import { createRegistry } from '#/client/registry'
import type { HubClient, TabPort } from '#/client/registry'
import type { HubToTab } from '#/core/protocol'
import { topicKey } from '#/core/topics'
import type { Frame } from '#/core/topics'

/** A hub with no venue behind it: it answers each request with those of `frames` whose topic was asked for, and sends nothing else. */
export const hubWith = (frames: readonly Frame[]): HubClient => feedableHub(frames).hub

/** Like `hubWith`, and `send` later delivers a frame to every tab that asked for its topic. */
export function feedableHub(frames: readonly Frame[]): { hub: HubClient; send: (frame: Frame) => void } {
  let tabs = 0
  const listeners = new Set<{ wanted: Set<string>; deliver: (message: HubToTab) => void }>()
  const connect = (): TabPort => {
    const listener = { wanted: new Set<string>(), deliver: (_message: HubToTab) => {} }
    listeners.add(listener)
    return {
      mode: 'dedicated',
      post: (message) => {
        if (message.t !== 'want') return
        const wanted = new Set(message.topics.map(topicKey))
        for (const key of wanted) listener.wanted.add(key)
        const answer = frames.filter((frame) => wanted.has(frame.key))
        if (answer.length > 0) queueMicrotask(() => listener.deliver({ t: 'frames', frames: answer }))
      },
      close: () => {},
      listen: (onMessage) => {
        listener.deliver = onMessage
      },
    }
  }
  const hub = createRegistry(
    connect,
    {
      holdLiveness: (_tab, ready) => ready(),
      newTabId: () => toTabId(`test-${++tabs}`),
      isVisible: () => true,
      requestFrame: (callback) => callback(),
      onVisibility: () => {},
      onPageHide: () => {},
      onPageRestore: () => {},
    },
    () => {},
  )
  const send = (frame: Frame) => {
    for (const listener of listeners)
      if (listener.wanted.has(frame.key)) listener.deliver({ t: 'frames', frames: [frame] })
  }
  return { hub, send }
}

export function renderWithApp(ui: ReactNode, { hub = hubWith([]) }: { readonly hub?: HubClient } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <HubContext value={hub}>{children}</HubContext>
      </QueryClientProvider>
    ),
  })
}
