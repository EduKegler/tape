import { HeadContent, Scripts, createRootRouteWithContext } from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { TanStackDevtools } from '@tanstack/react-devtools'

import { WagmiProvider } from 'wagmi'
import type { QueryClient } from '@tanstack/react-query'
import { HubProvider } from '#/client/hooks'
import { wagmiConfig } from '#/wallet/config'
import { ConnectProvider } from '#/wallet/Connect'
import { useErrorReports, usePageViews } from '#/analytics/track'
import { SITE_DESCRIPTION, notFoundHead } from '#/seo'
import { NETWORK } from '#/site'
import { RouteAnnouncer } from '#/ui/RouteAnnouncer'
import TanStackQueryDevtools from '../integrations/tanstack-query/devtools'

import appCss from '../styles.css?url'

interface MyRouterContext {
  queryClient: QueryClient
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
  head: ({ match }) => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1',
      },
      // TanStack Router marks the root match _notFound when a path matches no route or a route throws notFound with no boundary of its own.
      ...(match._notFound ? notFoundHead(NETWORK).meta : [{ title: 'Tape' }]),
      {
        name: 'description',
        content: SITE_DESCRIPTION,
      },
    ],
    links: [
      {
        rel: 'stylesheet',
        href: appCss,
      },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
    ],
  }),
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  usePageViews()
  useErrorReports()
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <WagmiProvider config={wagmiConfig}>
          <ConnectProvider>
            <HubProvider>{children}</HubProvider>
          </ConnectProvider>
        </WagmiProvider>
        <RouteAnnouncer />
        <TanStackDevtools
          config={{
            position: 'bottom-right',
          }}
          plugins={[
            {
              name: 'Tanstack Router',
              render: <TanStackRouterDevtoolsPanel />,
            },
            TanStackQueryDevtools,
          ]}
        />
        <Scripts />
      </body>
    </html>
  )
}
