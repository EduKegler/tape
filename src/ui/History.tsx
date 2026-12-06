import { useEffect, useId, useRef, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { useVirtualizer } from '@tanstack/react-virtual'
import { isAddress } from 'viem'
import { selectHistory, summarize, toCsv } from '@tape/trade/history'
import type { FundingPayment, RealizedFill, Totals } from '@tape/trade/history'
import { amount, format } from '@tape/trade/money'
import type { TradeVenueId } from '@tape/trade/types'
import { useWalletConnection } from '#/wallet/connection'
import { HISTORY_VENUES, historyQuery, useDydxAddress } from '#/trade/history'
import { NETWORK, VENUES } from '#/site'
import { ErrorMark } from './ErrorMark'
import { lastHistorySearch } from './HistoryLink'
import { PILL_GROUP, Panel, Segmented } from './Panel'
import { Button, InlineInput, LiveSlot, NoData, Select, Table } from './primitives'
import type { Column } from './primitives'
import { useNow } from './now'
import { readState } from './panel-state'
import { PanelStatus } from './PanelStatus'
import { ReadNote } from './TradeNote'
import { presets, utcDay } from './history-presets'
import { DYDX_ADDRESS, WALLET } from './history-search'
import type { HistorySearch } from './history-search'

type Row =
  | { readonly kind: 'fill'; readonly time: number; readonly fill: RealizedFill }
  | { readonly kind: 'funding'; readonly time: number; readonly payment: FundingPayment }

const ROW = 27.625

const utcTime = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ')
const money = (value: string) => format(amount(value), 2)
const unreadEmpty = (reading: boolean) => (reading ? 'Reading history…' : 'Connect a wallet or paste an address.')
const readStamp = (ms: number) => new Date(ms).toISOString().slice(0, 19).replaceAll(/[-:]/g, '') + 'Z'

export function History({ search, onSearch }: { search: HistorySearch; onSearch: (next: HistorySearch) => void }) {
  const [now] = useState(() => Date.now())
  useEffect(() => lastHistorySearch.setState(() => search), [search])
  const { address: connected } = useWalletConnection()
  const wallet = (search.address ?? connected ?? null)?.toLowerCase() ?? null
  const owned = wallet !== null && wallet === connected?.toLowerCase() && isAddress(wallet) ? wallet : null
  const derived = useDydxAddress(owned)
  const dydx = search.dydx ?? derived
  const addressOf = (venue: TradeVenueId) => (venue === 'dydx' ? dydx : wallet)
  const results = useQueries({ queries: HISTORY_VENUES.map((venue) => historyQuery(venue, addressOf(venue))) })
  const read = results.filter((result) => result.data && !result.error)
  const readAt = read.length > 0 ? Math.min(...read.map((result) => result.dataUpdatedAt)) : null
  const reading = results.some((result) => result.isFetching)
  const clock = useNow(reading)
  const selected = selectHistory(
    read.flatMap((result) => (result.data ? [result.data] : [])),
    {
      venue: search.venue === 'all' ? null : search.venue,
      market: search.market ?? null,
      from: search.from ?? null,
      to: search.to ?? null,
    },
  )
  const failed = HISTORY_VENUES.filter((_, index) => results[index]!.error).map((venue) => VENUES[venue].label)
  const unread = failed.length > 0 ? new Intl.ListFormat('en').format(failed) : null
  const emptyBecause = (failedLead: string, emptyPeriod: string) =>
    unread ? `${failedLead} ${unread} could not be read.` : readAt === null ? unreadEmpty(reading) : emptyPeriod
  const totals = summarize(selected.fills, selected.funding, (entry) =>
    search.totals === 'venue' ? VENUES[entry.venue].label : new Date(entry.time).toISOString().slice(0, 7),
  )
  const all = search.totals === 'venue' ? summarize(selected.fills, selected.funding, () => 'All venues') : []
  const fills = search.kind === 'funding' ? [] : selected.fills
  const payments = search.kind === 'fills' ? [] : selected.funding
  const set = (patch: Partial<HistorySearch>) => onSearch({ ...search, ...patch })
  const refreshAll = () =>
    HISTORY_VENUES.forEach((venue, index) => {
      if (addressOf(venue)) void results[index]!.refetch()
    })
  const exportCsv = () => {
    if (readAt === null) return
    const blob = new Blob([toCsv(fills, payments, NETWORK)], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `tape-history-${NETWORK}-${search.from ?? 'start'}-${search.to ?? utcDay(now)}-read-${readStamp(readAt)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }
  return (
    <main className="grid flex-1 gap-2.5 p-2.5 lg:min-h-0 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <Panel title="Accounts">
        <div className="flex h-full flex-col overflow-y-auto text-sm">
          <Addresses
            typed={{ wallet: search.address ?? '', dydx: search.dydx ?? '' }}
            fallback={{ wallet: connected?.toLowerCase() ?? null, dydx: derived }}
            onSubmit={(next) =>
              set({ address: next.wallet || undefined, dydx: next.dydx || undefined, market: undefined })
            }
          />
          <ul className="flex flex-col" aria-label="Venues">
            {HISTORY_VENUES.map((venue, index) => (
              <VenueStatus
                key={venue}
                venue={venue}
                address={addressOf(venue)}
                result={results[index]!}
                onRefresh={() => void results[index]!.refetch()}
              />
            ))}
          </ul>
          <p className="p-3 text-xs/snug text-level3">
            History is read from each venue&apos;s public API with no key. Realized PnL is before fees and funding, and
            net is realized minus fees plus funding. Days are UTC.
          </p>
        </div>
      </Panel>
      <div className="grid gap-2.5 lg:min-h-0 lg:grid-rows-[auto_minmax(0,1fr)]">
        <Panel
          title="Totals"
          status={
            <span className="flex items-baseline gap-2">
              <PanelStatus state={readState({ readAt, reading, now: clock })} />
              {readAt !== null && (
                <Button look="link" onClick={refreshAll} disabled={reading}>
                  Refresh
                </Button>
              )}
            </span>
          }
          aside={
            <Segmented
              label="Totals by"
              value={search.totals}
              onChange={(by) => set({ totals: by })}
              options={[
                { value: 'venue', label: 'By venue' },
                { value: 'month', label: 'By month' },
              ]}
            />
          }
        >
          {unread && (
            <p className="mx-3 my-1.5 flex gap-1.5 text-sm text-level1">
              <ErrorMark />
              Could not read {unread}. These totals leave {failed.length > 1 ? 'them' : 'it'} out.
            </p>
          )}
          <TotalsTable
            rows={[...totals, ...all]}
            first={search.totals === 'venue' ? 'Venue' : 'Month'}
            empty={emptyBecause('No totals to show.', 'Nothing in this period.')}
          />
        </Panel>
        <Panel
          title="Fills and funding"
          aside={
            <Button
              look="secondary"
              size="sm"
              onClick={exportCsv}
              disabled={reading || readAt === null || fills.length + payments.length === 0}
            >
              Export CSV
            </Button>
          }
        >
          <div className="flex h-full min-h-80 flex-col">
            <Filters search={search} markets={selected.markets} now={now} set={set} />
            <Rows
              fills={fills}
              payments={payments}
              empty={emptyBecause('Nothing to show.', 'No fills or funding in this period.')}
            />
          </div>
        </Panel>
      </div>
    </main>
  )
}

const HINT_AFTER_CHARACTERS = 6

function Addresses({
  typed,
  fallback,
  onSubmit,
}: {
  typed: { wallet: string; dydx: string }
  fallback: { wallet: string | null; dydx: string | null }
  onSubmit: (next: { wallet: string; dydx: string }) => void
}) {
  const [draft, setDraft] = useState(typed)
  const [blurred, setBlurred] = useState({ wallet: false, dydx: false })
  const walletHintId = useId()
  const dydxHintId = useId()
  const walletOk = draft.wallet === '' || WALLET.test(draft.wallet)
  const dydxOk = draft.dydx === '' || DYDX_ADDRESS.test(draft.dydx)
  const hinted = (field: 'wallet' | 'dydx', ok: boolean) =>
    !ok && (blurred[field] || draft[field].length >= HINT_AFTER_CHARACTERS)
  const walletHinted = hinted('wallet', walletOk)
  const dydxHinted = hinted('dydx', dydxOk)
  return (
    <form
      className="flex flex-col gap-2.5 border-b border-rule p-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (walletOk && dydxOk) onSubmit(draft)
      }}
    >
      <label className="flex flex-col gap-2.5 text-xs text-level3">
        Wallet, for Hyperliquid and Orderly
        <InlineInput
          size="lg"
          value={draft.wallet}
          onChange={(event) => setDraft({ ...draft, wallet: event.target.value.trim() })}
          onBlur={() => setBlurred({ ...blurred, wallet: draft.wallet !== '' })}
          placeholder={fallback.wallet ?? '0x…'}
          spellCheck={false}
          aria-invalid={!walletOk}
          aria-describedby={walletHinted ? walletHintId : undefined}
        />
      </label>
      <LiveSlot>
        {walletHinted && <AddressHint id={walletHintId}>0x followed by 40 hex characters.</AddressHint>}
      </LiveSlot>
      <label className="flex flex-col gap-2.5 text-xs text-level3">
        dYdX address
        <InlineInput
          size="lg"
          value={draft.dydx}
          onChange={(event) => setDraft({ ...draft, dydx: event.target.value.trim() })}
          onBlur={() => setBlurred({ ...blurred, dydx: draft.dydx !== '' })}
          placeholder={fallback.dydx ?? 'dydx1…'}
          spellCheck={false}
          aria-invalid={!dydxOk}
          aria-describedby={dydxHinted ? dydxHintId : undefined}
        />
      </label>
      <LiveSlot>
        {dydxHinted && <AddressHint id={dydxHintId}>dydx1 followed by 38 lowercase letters and digits.</AddressHint>}
      </LiveSlot>
      <Button look="primary" size="lg" type="submit" disabled={!walletOk || !dydxOk} className="mt-1 font-semibold">
        Read history
      </Button>
    </form>
  )
}

function AddressHint({ id, children }: { id: string; children: string }) {
  return (
    <span className="flex gap-1.5 text-sm">
      <ErrorMark />
      <span id={id} className="min-w-0 text-level1">
        {children}
      </span>
    </span>
  )
}

function VenueStatus({
  venue,
  address,
  result,
  onRefresh,
}: {
  venue: TradeVenueId
  address: string | null
  result: ReturnType<typeof useQueries<ReturnType<typeof historyQuery>[]>>[number]
  onRefresh: () => void
}) {
  const label = VENUES[venue].label
  const history = result.data
  return (
    <li className="flex flex-col gap-2 border-b border-rule p-3" data-history-venue={venue}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-base font-semibold text-level1">{label}</span>
        {address && (
          <Button look="action" onClick={onRefresh} disabled={result.isFetching}>
            {result.isFetching ? 'Reading…' : 'Refresh'}
          </Button>
        )}
      </div>
      {!address && (
        <p className="text-level3">
          {venue === 'dydx'
            ? 'Paste a dYdX address, or unlock dYdX in the order ticket.'
            : 'Connect a wallet or paste an address.'}
        </p>
      )}
      {address && (
        <p title={address} className="num truncate text-xs text-level3">
          {address}
        </p>
      )}
      {result.error && (
        <ReadNote what={`${label} history`} error={result.error.error} onRetry={onRefresh} busy={result.isFetching} />
      )}
      {history && (
        <p className="text-level2 tabular-nums">
          {history.fills.length} fills · {history.funding.length} funding payments
        </p>
      )}
      {history?.gaps.map((gap) => (
        <p key={gap} className="text-xs/snug text-level3">
          {gap}
        </p>
      ))}
    </li>
  )
}

function Filters({
  search,
  markets,
  now,
  set,
}: {
  search: HistorySearch
  markets: string[]
  now: number
  set: (patch: Partial<HistorySearch>) => void
}) {
  const options = search.market && !markets.includes(search.market) ? [...markets, search.market].sort() : markets
  return (
    <div className="flex min-h-13.5 shrink-0 flex-wrap items-center gap-5 border-b border-rule px-3 py-1.5 text-sm">
      <Segmented
        pills
        label="Venue"
        value={search.venue}
        onChange={(venue) => set({ venue, market: undefined })}
        options={[
          { value: 'all', label: 'All' },
          ...HISTORY_VENUES.map((venue) => ({ value: venue, label: VENUES[venue].label })),
        ]}
      />
      <Segmented
        pills
        label="Type"
        value={search.kind}
        onChange={(kind) => set({ kind })}
        options={[
          { value: 'all', label: 'All' },
          { value: 'fills', label: 'Fills' },
          { value: 'funding', label: 'Funding' },
        ]}
      />
      <label className="flex items-center">
        <span className="sr-only">Market</span>
        <Select size="filter" value={search.market ?? ''} onChange={(value) => set({ market: value || undefined })}>
          <option value="">All markets</option>
          {options.map((market) => (
            <option key={market} value={market}>
              {market}
            </option>
          ))}
        </Select>
      </label>
      <div role="group" aria-label="Period" className="flex flex-wrap items-center gap-5">
        <div className={PILL_GROUP}>
          {presets(now).map((preset) => (
            <Button
              key={preset.label}
              look="pill"
              aria-pressed={search.from === preset.from && search.to === preset.to}
              onClick={() => set({ from: preset.from, to: preset.to })}
            >
              {preset.label}
            </Button>
          ))}
        </div>
        <DateField
          label="From"
          value={search.from}
          onChange={(from) => set({ from, to: from && search.to && from > search.to ? undefined : search.to })}
        />
        <DateField
          label="To"
          value={search.to}
          onChange={(to) => set({ to, from: to && search.from && search.from > to ? undefined : search.from })}
        />
      </div>
    </div>
  )
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string | undefined
  onChange: (day: string | undefined) => void
}) {
  const [editing, setEditing] = useState(false)
  return (
    <InlineInput
      size="md"
      type={editing || value ? 'date' : 'text'}
      aria-label={label}
      placeholder={label}
      className="w-30"
      value={value ?? ''}
      onFocus={() => setEditing(true)}
      onBlur={() => setEditing(false)}
      onChange={(event) => onChange(event.target.value || undefined)}
    />
  )
}

const TOTALS_HEIGHT = 'h-36'

function TotalsTable({ rows, first, empty }: { rows: Totals[]; first: string; empty: string }) {
  if (rows.length === 0) return <NoData className={TOTALS_HEIGHT}>{empty}</NoData>
  const columns: Column<Totals>[] = [
    {
      header: first,
      cell: (total) => (
        <>
          {total.group}
          {total.asset !== 'USDC' && <span className="text-level3"> · {total.asset}</span>}
        </>
      ),
    },
    { header: 'Fills', cell: (total) => total.fills },
    { header: 'Realized PnL', cell: (total) => <Signed value={total.realized} /> },
    { header: 'Fees', cell: (total) => money(total.fees) },
    { header: 'Funding', cell: (total) => <Signed value={total.funding} /> },
    { header: 'Net', cell: (total) => <Signed value={total.net} /> },
  ]
  return (
    <div className={`${TOTALS_HEIGHT} overflow-y-auto`}>
      <Table rows={rows} rowKey={(total) => `${total.group}:${total.asset}`} columns={columns} />
    </div>
  )
}

function Signed({ value, exact = false }: { value: string; exact?: boolean }) {
  const shown = exact ? value : money(value)
  const signed = Number(value)
  return <span className={signed < 0 ? 'text-ask' : signed === 0 ? 'text-level3' : 'text-level1'}>{shown}</span>
}

const COLUMNS = 'grid-cols-[11rem_6rem_minmax(6rem,1fr)_4rem_4rem_1fr_1fr_1fr_1fr_1fr]'

function Rows({ fills, payments, empty }: { fills: RealizedFill[]; payments: FundingPayment[]; empty: string }) {
  const rows = [
    ...fills.map((fill): Row => ({ kind: 'fill', time: fill.time, fill })),
    ...payments.map((payment): Row => ({ kind: 'funding', time: payment.time, payment })),
  ].sort((left, right) => right.time - left.time)
  const scroller = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW,
    overscan: 12,
  })
  return (
    <div
      role="table"
      aria-label="Fills and funding"
      aria-rowcount={rows.length + 1}
      className="flex min-h-0 flex-1 flex-col overflow-x-auto text-sm"
    >
      <div
        role="row"
        aria-rowindex={1}
        className={`grid h-8 min-w-240 shrink-0 ${COLUMNS} items-center gap-2 px-3 text-xs text-level3`}
      >
        <span role="columnheader">Time (UTC)</span>
        <span role="columnheader">Venue</span>
        <span role="columnheader">Market</span>
        <span role="columnheader">Type</span>
        <span role="columnheader">Side</span>
        <span role="columnheader" className="text-right">
          Size
        </span>
        <span role="columnheader" className="text-right">
          Price
        </span>
        <span role="columnheader" className="text-right">
          Fee
        </span>
        <span role="columnheader" className="text-right">
          Realized PnL
        </span>
        <span role="columnheader" className="text-right">
          Funding
        </span>
      </div>
      <div
        ref={scroller}
        role="rowgroup"
        aria-label="History rows"
        // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- axe's scrollable-region-focusable: the keyboard scrolls the rows from here
        tabIndex={0}
        className="min-h-0 min-w-240 flex-1 overflow-y-auto"
      >
        {rows.length === 0 && (
          <div role="row">
            <span role="cell" className="block px-3 py-2 text-sm text-level3">
              {empty}
            </span>
          </div>
        )}
        <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
          {virtual.getVirtualItems().map((item) => {
            const row = rows[item.index]
            if (!row) return null
            const entry = row.kind === 'fill' ? row.fill : row.payment
            return (
              <div
                key={item.key}
                role="row"
                aria-rowindex={item.index + 2}
                className={`absolute inset-x-0 grid h-8.5 ${COLUMNS} items-center gap-2 border-t border-rule px-3 text-level2`}
                style={{ transform: `translateY(${item.start}px)` }}
              >
                <span role="cell" className="num whitespace-nowrap">
                  {utcTime(row.time)}
                </span>
                <span role="cell">{VENUES[entry.venue].label}</span>
                <span role="cell" className="truncate text-level1">
                  {entry.symbol}
                </span>
                {row.kind === 'fill' ? <FillCells fill={row.fill} /> : <FundingCells payment={row.payment} />}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function FillCells({ fill }: { fill: RealizedFill }) {
  return (
    <>
      <span role="cell">{fill.liquidation ? 'Liquidation' : 'Fill'}</span>
      <span role="cell" className={fill.side === 'buy' ? 'text-bid' : 'text-ask'}>
        {fill.side === 'buy' ? 'Buy' : 'Sell'}
      </span>
      <span role="cell" className="num text-right">
        {fill.size}
      </span>
      <span role="cell" className="num text-right">
        {fill.px}
      </span>
      <span role="cell" className="num text-right">
        {fill.fee}
      </span>
      <span
        role="cell"
        className="num text-right"
        title={fill.pnlSource === 'computed' ? 'Computed by Tape' : `As ${VENUES[fill.venue].label} reports it`}
      >
        <Signed value={fill.pnl} exact />
        {fill.pnlSource === 'computed' && <span className="text-level3">*</span>}
      </span>
      <span role="cell" />
    </>
  )
}

function FundingCells({ payment }: { payment: FundingPayment }) {
  return (
    <>
      <span role="cell">Funding</span>
      <span role="cell" />
      <span role="cell" className="num text-right">
        {payment.position ?? ''}
      </span>
      <span role="cell" />
      <span role="cell" />
      <span role="cell" />
      <span role="cell" className="num text-right">
        <Signed value={payment.amount} exact />
      </span>
    </>
  )
}
