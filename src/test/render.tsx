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
export function hubWith(frames: readonly Frame[]): HubClient {
  let tabs = 0
  const connect = (): TabPort => {
    let deliver: (message: HubToTab) => void = () => {}
    return {
      mode: 'dedicated',
      post: (message) => {
        if (message.t !== 'want') return
        const wanted = new Set(message.topics.map(topicKey))
        const answer = frames.filter((frame) => wanted.has(frame.key))
        if (answer.length > 0) queueMicrotask(() => deliver({ t: 'frames', frames: answer }))
      },
      close: () => {},
      listen: (onMessage) => {
        deliver = onMessage
      },
    }
  }
  return createRegistry(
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
