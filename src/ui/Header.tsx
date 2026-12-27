import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { shallow } from '@tanstack/store'
import { PINNED_BASES, marketKey } from '@tape/core/ids'
import type { Base, VenueId } from '@tape/core/ids'
import { useFrame } from '#/client/hooks'
import { NETWORK } from '#/site'
import { WalletButton } from '#/wallet/Wallet'
import { formatCompact, formatPct, formatPrice } from './format'
import { HistoryLink } from './HistoryLink'
import { MarketSearch } from './MarketSearch'
import { TopicStatus } from './PanelStatus'
import { marketQuery, statsQuery } from './queries'
import { SideMark } from './SideMark'
import { MARK, WORDMARK } from './TapeMark'

export function Header({ venue, base }: { venue: VenueId; base: Base }) {
  const bases = PINNED_BASES.includes(base) ? PINNED_BASES : [...PINNED_BASES, base]
  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-2 bg-surface px-4 py-1.5 lg:h-14.75 lg:flex-nowrap lg:py-0">
      <Brand />
      <nav aria-label="Market" className="flex shrink-0 items-stretch gap-1 self-stretch">
        {bases.map((marketBase) => (
          <Link
            key={marketBase}
            to="/$venue/$base"
            params={{ venue, base: marketBase }}
            search={(search) => search}
            aria-current={marketBase === base ? 'page' : undefined}
            className="flex items-center px-2.5 py-1 text-base font-medium text-level3 hover:text-level1 aria-[current=page]:text-level1 aria-[current=page]:inset-shadow-selected"
          >
            {marketBase}
          </Link>
        ))}
      </nav>
      <MarketSearch venue={venue} />
      <Ticker venue={venue} base={base} />
      <div className="ml-auto flex shrink-0 items-center gap-4">
        <HistoryLink className="text-sm font-medium text-level1 hover:text-level2">History</HistoryLink>
        <WalletButton />
      </div>
    </header>
  )
}

export function Brand() {
  return (
    <Link to="/" preload={false} className="flex shrink-0 items-center gap-2 text-level1">
      <svg role="img" aria-label="Tape" viewBox="0 0 95 32" className="h-5 w-auto">
        <path fill="currentColor" d={`${MARK}${WORDMARK}`} />
      </svg>
      {NETWORK === 'testnet' && (
        <span className="rounded-sm bg-level1/12 px-2 py-0.5 text-xs text-level1">Testnet</span>
      )}
    </Link>
  )
}

function Ticker({ venue, base }: { venue: VenueId; base: Base }) {
  const topic = { kind: 'trades', market: marketKey(venue, base) } as const
  const last = useFrame(topic, (frame) => ({ px: frame?.last ?? '', side: frame?.lastSide ?? null }), shallow)
  const stats = useQuery(statsQuery(venue, base))
  const daily = stats.data
  const spec = useQuery(marketQuery(venue, base)).data
  const awaitsPerpStats = !daily && venue !== 'binance'
  return (
    <div className="contents min-w-0 items-baseline gap-3 sm:order-last sm:flex sm:basis-full lg:order-0 lg:basis-auto">
      <dl className="grid min-w-0 basis-full grid-cols-[repeat(3,auto)] items-baseline justify-start gap-5 text-sm min-[26rem]:flex min-[26rem]:flex-wrap sm:basis-auto lg:h-11.5 lg:overflow-hidden">
        <div>
          <dt className="sr-only">Last price</dt>
          <dd
            className={`num flex items-baseline gap-1.5 text-2xl leading-none font-semibold ${last.side === 'sell' ? 'text-ask' : last.side === 'buy' ? 'text-bid' : 'text-level1'}`}
          >
            {last.side && (
              <>
                <SideMark side={last.side} className="size-5.5" />
                <span className="sr-only">{last.side === 'buy' ? 'Buy' : 'Sell'} </span>
              </>
            )}
            {last.px || '—'}
          </dd>
        </div>
        <Stat
          label="24h"
          value={daily ? formatPct(daily.changePct) : '—'}
          tone={daily ? (daily.changePct >= 0 ? 'text-bid' : 'text-ask') : ''}
        />
        <Stat label="Volume" value={daily ? formatCompact(daily.volumeQuote) : '—'} />
        {daily?.fundingRate != null && <Stat label="Funding 1h" value={formatPct(daily.fundingRate * 100, 4)} />}
        {daily?.indexPrice != null && (
          <Stat label="Index" value={spec ? formatPrice(daily.indexPrice, spec.scale.px) : '—'} />
        )}
        {awaitsPerpStats && (
          <>
            <Stat label="Funding 1h" value="—" className="invisible lg:hidden" />
            <Stat label="Index" value="—" className="invisible lg:hidden" />
          </>
        )}
      </dl>
      <div className="shrink-0">
        <TopicStatus
          topic={topic}
          error={stats.isError ? 'Could not load 24h stats.' : null}
          onRetry={() => void stats.refetch()}
        />
      </div>
    </div>
  )
}

function Stat({
  label,
  value,
  tone = '',
  className = '',
}: {
  label: string
  value: string
  tone?: string
  className?: string
}) {
  return (
    <div className={`flex flex-col leading-tight ${className}`}>
      <dt className="text-xs text-level3">{label}</dt>
      <dd className={`num text-sm font-medium ${tone || 'text-level1'}`}>{value}</dd>
    </div>
  )
}
