import { createFileRoute, notFound, stripSearchParams, useRouter } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { z } from 'zod'
import { INTERVALS, isBase, isVenueId, marketKey } from '@tape/core/ids'
import type { Base, VenueId } from '@tape/core/ids'
import { NETWORK, SITE_URL, VENUES } from '#/site'
import { marketHead, notFoundHead } from '#/seo'
import { useAccountRef } from '#/trade/hooks'
import { About } from '#/ui/About'
import { CandleChart } from '#/ui/CandleChart'
import { Compare } from '#/ui/Compare'
import { DepthChart } from '#/ui/DepthChart'
import { Header } from '#/ui/Header'
import { OrderBook } from '#/ui/OrderBook'
import { PageNotice } from '#/ui/PageNotice'
import { marketQuery } from '#/ui/queries'
import { StatusBar } from '#/ui/StatusBar'
import { Ticket } from '#/ui/Ticket'
import { Account } from '#/ui/Account'
import { Trades } from '#/ui/Trades'
import { VenueStrip } from '#/ui/VenueStrip'

const SEARCH_DEFAULTS = { interval: '1m' } as const

const searchSchema = z.object({
  group: z.number().positive().optional().catch(undefined),
  interval: z.enum(INTERVALS).default(SEARCH_DEFAULTS.interval).catch(SEARCH_DEFAULTS.interval),
})

export const Route = createFileRoute('/$venue/$base')({
  params: {
    parse: (params): { venue: VenueId; base: Base } => {
      if (!isVenueId(params.venue) || !isBase(params.base)) throw notFound()
      return { venue: params.venue, base: params.base }
    },
    stringify: (params) => params,
  },
  validateSearch: searchSchema,
  search: { middlewares: [stripSearchParams(SEARCH_DEFAULTS)] },
  head: ({ params, match }) =>
    isVenueId(params.venue) && isBase(params.base)
      ? marketHead({
          venue: params.venue,
          venueLabel: VENUES[params.venue].label,
          base: params.base,
          network: NETWORK,
          site: SITE_URL,
          listed: match.context.queryClient.getQueryData(marketQuery(params.venue, params.base).queryKey) !== null,
        })
      : notFoundHead(NETWORK),
  component: Market,
})

function Market() {
  const { venue, base } = Route.useParams()
  const search = Route.useSearch()
  const group = search.group === undefined ? '' : String(search.group)
  const navigate = Route.useNavigate()
  const market = marketKey(venue, base)
  const unlisted = useQuery(marketQuery(venue, base)).data === null
  const hasAccount = useAccountRef(venue) !== null
  const router = useRouter()
  useEffect(() => {
    // TanStack Router runs head only when a route loads, so a title that depends on a query needs the route invalidated.
    if (unlisted) void router.invalidate()
  }, [unlisted, router])
  return (
    <div data-venue={venue} className="flex min-h-dvh flex-col bg-ground lg:h-dvh">
      <Header venue={venue} base={base} />
      <VenueStrip base={base} current={venue} />
      {unlisted ? (
        <Unlisted venue={venue} base={base} />
      ) : (
        <main className="grid flex-1 grid-cols-[minmax(0,1fr)] gap-2.5 p-2.5 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_18.25rem_16.5rem_22rem] lg:grid-rows-[minmax(0,1fr)_13rem_12rem] wide:grid-cols-[minmax(0,1fr)_19.75rem_16.5rem_22rem] wide:grid-rows-[minmax(0,1fr)_13rem_13rem]">
          <h1 className="sr-only">
            {base} order book on {VENUES[venue].label}
          </h1>
          <div className="rounded-lg lg:col-start-4 lg:row-span-2 lg:row-start-1 lg:min-h-0 lg:overflow-y-auto">
            <Ticket venue={venue} base={base} group={group} />
          </div>
          <div
            className={`h-72 lg:col-span-3 lg:col-start-1 lg:row-start-3 lg:h-auto lg:min-h-0 ${hasAccount ? '' : 'lg:w-56'}`}
          >
            <Account venue={venue} base={base} />
          </div>
          <div className="h-80 lg:col-start-1 lg:row-start-1 lg:h-auto lg:min-h-0">
            <CandleChart
              key={market}
              venue={venue}
              base={base}
              interval={search.interval}
              onInterval={(interval) =>
                void navigate({ search: (current) => ({ ...current, interval }), replace: true })
              }
            />
          </div>
          <div className="h-[660px] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:h-auto lg:min-h-0">
            <OrderBook
              market={market}
              group={group}
              onGroup={(picked) =>
                void navigate({ search: (current) => ({ ...current, group: Number(picked) }), replace: true })
              }
            />
          </div>
          <div className="h-80 lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:h-auto lg:min-h-0">
            <Trades market={market} source={`${base} · ${VENUES[venue].label}`} />
          </div>
          <div className="h-52 lg:col-start-1 lg:row-start-2 lg:h-auto lg:min-h-0">
            <DepthChart key={market} market={market} base={base} />
          </div>
          <div className="lg:col-start-4 lg:row-start-3 lg:min-h-0">
            <Compare base={base} current={venue} />
          </div>
          <div
            className={`lg:col-span-3 lg:col-start-1 lg:row-start-3 lg:min-h-0 lg:w-[calc(100%-14.625rem)] lg:justify-self-end ${hasAccount ? 'lg:hidden' : ''}`}
          >
            <About venue={venue} base={base} />
          </div>
        </main>
      )}
      <StatusBar venue={venue} />
    </div>
  )
}

function Unlisted({ venue, base }: { venue: VenueId; base: Base }) {
  return (
    <PageNotice
      heading={
        <>
          Tape does not show {base} on {VENUES[venue].label}
        </>
      }
    >
      <p className="text-sm text-level3">
        {VENUES[venue].label} does not list it, or Tape leaves it out. Pick another market in the header or another
        venue above.
      </p>
    </PageNotice>
  )
}
