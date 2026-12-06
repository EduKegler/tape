import { useId, useState } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Base, VenueId } from '@tape/core/ids'
import { isMovable, leverageOf, orderKindLabel, pnlAt, roeOf } from '@tape/trade/position'
import { sizedLegs } from '@tape/trade/protect'
import type {
  AccountRef,
  Capabilities,
  Command,
  Fill,
  OpenOrder,
  OrderRef,
  Position,
  TradeError,
  Trail,
} from '@tape/trade/types'
import { VENUES } from '#/site'
import { useAccountView, useTradeCommands, useTradeSession } from '#/trade/hooks'
import type { KeyForget, TradeSession } from '#/trade/hooks'
import { useStoredWithdrawal } from '#/trade/withdraw'
import { CancelAllPanel, CloseAllPanel } from './BatchPanel'
import { DepositButton } from './Deposit'
import { HistoryLink } from './HistoryLink'
import { MovePanel } from './MovePanel'
import { Panel, Segmented } from './Panel'
import { ConfirmAction } from './ConfirmAction'
import { useFocusFallback } from './focus-fallback'
import { PositionPanel } from './PositionPanel'
import type { PositionTab } from './PositionPanel'
import { Anchored, AnchoredHead, Button, InlineInput, LiveSlot, NoData, Table } from './primitives'
import type { Column } from './primitives'
import { specsQuery } from './queries'
import { domainOf } from './ruler-layout'
import { OrderNote, ReadNote } from './TradeNote'
import { describeError } from './trade-errors'
import { ErrorMark } from './ErrorMark'
import { useNow } from './now'
import { readState } from './panel-state'
import { PanelStatus } from './PanelStatus'
import { formatAgo, formatPct, formatSigned, groupedAmount } from './format'
import { armedLeg, ordered, shownPrice, shownSize } from './manage'
import { useChangedKeys } from './wash'
import { WithdrawButton } from './Withdraw'

type Tab = 'positions' | 'orders' | 'fills'

export function Account({ venue, base }: { venue: VenueId; base: Base }) {
  const session = useTradeSession(venue)
  const ref = session.status === 'ready' || session.status === 'setup' ? session.ref : null
  return (
    <Panel title="Account" bare={Boolean(ref)}>
      {ref ? (
        <AccountBody
          key={`${ref.venue}:${ref.network}:${ref.owner}`}
          account={ref}
          base={base}
          leverage={session.status === 'ready' && session.capabilities.leverage}
          forget={session.status === 'ready' ? session.forget : null}
          capabilities={session.status === 'ready' ? session.capabilities : null}
        />
      ) : (
        <NoData>{message(session, venue)}</NoData>
      )}
    </Panel>
  )
}

function message(session: TradeSession, venue: VenueId) {
  if (session.status === 'read-only') return `${VENUES[venue].label} is read only in Tape.`
  if (session.status === 'disconnected') return 'Connect a wallet to see positions and orders.'
  return 'Trading is not available here.'
}

type Open =
  | { readonly kind: 'position'; readonly symbol: string; readonly tab: PositionTab; readonly from: 'tpsl' | 'close' }
  | { readonly kind: 'order'; readonly ref: OrderRef }
  | { readonly kind: 'close-all' }
  | { readonly kind: 'cancel-all' }
  | null

function AccountBody({
  account,
  base,
  leverage,
  forget,
  capabilities,
}: {
  account: AccountRef
  base: Base
  leverage: boolean
  forget: KeyForget | null
  capabilities: Capabilities | null
}) {
  const [tab, setTab] = useState<Tab>('positions')
  const [open, setOpen] = useState<Open>(null)
  const { view, readAt, error, isFetching, retry } = useAccountView(account)
  const old = error !== null && view !== undefined
  const clock = useNow(old)
  const { run, last, inFlight } = useTradeCommands(account)
  const specs = useQuery(specsQuery(account.venue))
  const symbol = specs.data?.get(base)?.venueSymbol
  const snapshot = view?.kind === 'live' ? view.snapshot : null
  const storedWithdrawal = useStoredWithdrawal(account)
  const gone =
    snapshot !== null
    && ((open?.kind === 'position' && !snapshot.positions.some((position) => position.symbol === open.symbol))
      || (open?.kind === 'order' && !snapshot.orders.some((order) => order.ref === open.ref)))
  if (gone) setOpen(null)
  const holding = snapshot?.positions.find((position) => position.symbol === symbol)
  const held = holding ? (leverageOf(holding)?.toString() ?? null) : null
  const busy = (command: Command) => inFlight.some((pending) => JSON.stringify(pending) === JSON.stringify(command))
  const venue = VENUES[account.venue].label
  const specOf = (venueSymbol: string) =>
    [...(specs.data?.values() ?? [])].find((spec) => spec.venueSymbol === venueSymbol)
  const price = (venueSymbol: string, value: string) => {
    const spec = specOf(venueSymbol)
    return spec ? shownPrice(spec, Number(value)) : groupedAmount(value)
  }
  const size = (venueSymbol: string, value: string) => {
    const spec = specOf(venueSymbol)
    return spec ? shownSize(spec, value) : value.replace(/^-/, '')
  }
  const toggle = (next: Exclude<Open, null>) => (opening: boolean) => setOpen(opening ? next : null)
  const caps = capabilities
  const keepFocusIn = useFocusFallback()
  return (
    <div ref={keepFocusIn} className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-5 border-b border-rule px-3 text-sm">
        <Segmented
          tabs="roomy"
          label="Account view"
          value={tab}
          onChange={(next) => {
            setOpen(null)
            setTab(next)
          }}
          options={[
            { value: 'positions', label: `Positions${snapshot ? ` ${snapshot.positions.length}` : ''}` },
            { value: 'orders', label: `Orders${snapshot ? ` ${snapshot.orders.length}` : ''}` },
            { value: 'fills', label: 'Fills' },
          ]}
        />
        {tab === 'fills' && <HistoryLink className="text-level3 hover:text-level1">Full history</HistoryLink>}
        <span className="ml-auto flex flex-wrap items-center gap-3">
          {snapshot && (
            <span className="text-level3">
              Equity <span className="num font-medium text-level1">{groupedAmount(snapshot.equity)}</span> · Available{' '}
              <span className="num font-medium text-level1">{groupedAmount(snapshot.available)}</span>
            </span>
          )}
          {snapshot && caps && tab === 'positions' && (snapshot.positions.length > 0 || open?.kind === 'close-all') && (
            <Anchored
              open={open?.kind === 'close-all'}
              onOpenChange={toggle({ kind: 'close-all' })}
              trigger={
                <Button look="action" className="h-6 px-2">
                  {`Close all${snapshot.positions.length > 0 ? ` ${snapshot.positions.length}` : ''}`}
                </Button>
              }
            >
              <CloseAllPanel
                account={account}
                venue={venue}
                positions={snapshot.positions}
                specOf={specOf}
                caps={caps}
                onDone={() => setOpen(null)}
              />
            </Anchored>
          )}
          {snapshot && tab === 'orders' && (snapshot.orders.length > 0 || open?.kind === 'cancel-all') && (
            <Anchored
              open={open?.kind === 'cancel-all'}
              onOpenChange={toggle({ kind: 'cancel-all' })}
              trigger={
                <Button look="action" className="h-6 px-2">
                  Cancel all
                </Button>
              }
            >
              <CancelAllPanel
                account={account}
                venue={venue}
                orders={snapshot.orders}
                symbol={symbol}
                base={base}
                specOf={specOf}
                onDone={() => setOpen(null)}
              />
            </Anchored>
          )}
          {leverage && symbol && (
            <LeverageControl
              key={held ?? ''}
              current={held ?? ''}
              onSet={(multiplier) => run({ kind: 'leverage', symbol, leverage: multiplier })}
            />
          )}
          {forget && <ForgetKey forget={forget} venue={venue} />}
          <DepositButton account={account} available={snapshot?.available ?? null} />
          {(snapshot !== null || storedWithdrawal !== null) && (
            <WithdrawButton account={account} available={snapshot?.available ?? null} />
          )}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {error && (
          <div className="p-2 text-sm">
            <ReadNote what="the account" error={error} onRetry={retry} busy={isFetching} />
            {old && readAt !== null && (
              <PanelStatus state={readState({ readAt, reading: isFetching, failed: true, now: clock })} />
            )}
          </div>
        )}
        {!view && !error && <NoData>Loading account…</NoData>}
        {view?.kind === 'unknown' && <NoData>Enable trading to read this account.</NoData>}
        {view?.kind === 'empty' && !error && <NoData>No account on this venue yet. Deposit to start.</NoData>}
        {snapshot && tab === 'positions' && (
          <Positions
            rows={snapshot.positions}
            orders={snapshot.orders}
            price={price}
            size={size}
            caps={caps}
            old={old}
            unit={(position) => specOf(position.symbol)?.base ?? ''}
            current={open?.kind === 'position' ? open.symbol : null}
            viewOrders={() => {
              setOpen(null)
              setTab('orders')
            }}
            manage={(position, from) => {
              const spec = specOf(position.symbol)
              const key = { kind: 'position', symbol: position.symbol, from } as const
              const shown = open?.kind === 'position' && open.symbol === position.symbol ? open.tab : null
              return {
                open: open?.kind === 'position' && open.symbol === position.symbol && open.from === from,
                onOpenChange: (opening: boolean) =>
                  setOpen(opening ? { ...key, tab: from === 'close' ? 'close' : 'protect' } : null),
                panel:
                  spec && caps ? (
                    <>
                      <AnchoredHead>
                        {spec.base} {side(position.side)}{' '}
                        <span className="font-normal text-level3">{shownSize(spec, position.size)} · PnL</span>{' '}
                        <span className="num">{formatSigned(Number(position.unrealizedPnl))}</span>
                      </AnchoredHead>
                      <PositionPanel
                        account={account}
                        venue={venue}
                        position={position}
                        spec={spec}
                        caps={caps}
                        orders={snapshot.orders}
                        tab={shown ?? (from === 'close' ? 'close' : 'protect')}
                        onTab={(next) => setOpen({ ...key, tab: next })}
                      />
                    </>
                  ) : null,
              }
            }}
          />
        )}
        {snapshot && tab === 'orders' && (
          <Orders
            rows={snapshot.orders}
            price={price}
            quote={(venueSymbol) => specOf(venueSymbol)?.quote}
            size={(order) => size(order.symbol, ordered(order, snapshot.positions))}
            current={open?.kind === 'order' ? open.ref : null}
            old={old}
            busy={(order) => busy({ kind: 'cancel', order: order.ref })}
            onCancel={(order) => run({ kind: 'cancel', order: order.ref })}
            move={(order) => {
              const spec = specOf(order.symbol)
              const position = snapshot.positions.find((other) => other.symbol === order.symbol) ?? null
              return {
                open: open?.kind === 'order' && open.ref === order.ref,
                onOpenChange: toggle({ kind: 'order', ref: order.ref }),
                panel:
                  spec && caps ? (
                    <>
                      <AnchoredHead>
                        Move {spec.base} {side(order.side)}{' '}
                        <span className="font-normal text-level3">{orderKindLabel(order.kind).toLowerCase()}</span>
                      </AnchoredHead>
                      <MovePanel
                        account={account}
                        venue={venue}
                        order={order}
                        position={position}
                        spec={spec}
                        caps={caps}
                        orders={snapshot.orders}
                      />
                    </>
                  ) : null,
              }
            }}
          />
        )}
        {snapshot && tab === 'fills' && <Fills rows={snapshot.fills} />}
      </div>
      <OrderNote
        className="shrink-0 p-2"
        error={last.command ? last.error : null}
        outcome={last.command ? last.outcome : null}
      />
      {forget?.error && (
        <div className="shrink-0 p-2">
          <RevokeNote error={forget.error} />
        </div>
      )}
    </div>
  )
}

function ForgetKey({ forget, venue }: { forget: KeyForget; venue: string }) {
  if (!forget.revokes)
    return (
      <ConfirmAction
        label="Forget trading key"
        question={`Forget the trading key for ${venue} on this device?`}
        confirm="Forget key"
        keep="Keep key"
        disabled={forget.pending}
        onConfirm={forget.run}
      />
    )
  return (
    <ConfirmAction
      label={forget.pending ? 'Revoking…' : 'Revoke trading key'}
      question={`Revoke the trading key on ${venue}?`}
      confirm="Revoke key"
      keep="Keep key"
      disabled={forget.pending}
      onConfirm={forget.run}
    />
  )
}

function RevokeNote({ error }: { error: TradeError }) {
  const { title, detail } = describeError(error)
  const unanswered = error.kind === 'unknown-outcome'
  return (
    <div role="alert" data-trade-error={error.kind} className="flex gap-1.5 text-sm text-level2">
      <ErrorMark />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="font-medium text-level1">
          <span className="text-err">{unanswered ? 'No answer.' : 'Not revoked.'}</span>{' '}
          {unanswered
            ? 'The venue may have revoked the key. It stays on this device until a revoke goes through.'
            : `The key stays on this device. ${title}`}
        </p>
        {detail && <p className="text-xs break-all text-level3">{detail}</p>}
      </div>
    </div>
  )
}

const LEVERAGE_RANGE = { min: 1, max: 50 }

function leverageError(value: string): string | undefined {
  const leverage = Number(value)
  return value && !(Number.isInteger(leverage) && leverage >= LEVERAGE_RANGE.min && leverage <= LEVERAGE_RANGE.max)
    ? `Whole number from ${LEVERAGE_RANGE.min} to ${LEVERAGE_RANGE.max}`
    : undefined
}

function LeverageControl({ current, onSet }: { current: string; onSet: (n: number) => void }) {
  const [value, setValue] = useState(current)
  const error = leverageError(value)
  const id = useId()
  return (
    <form
      className="flex items-center gap-1.5 text-level3"
      onSubmit={(event) => {
        event.preventDefault()
        if (value && !error) onSet(Number(value))
      }}
    >
      <label htmlFor={id}>Leverage</label>
      <InlineInput
        id={id}
        inputMode="numeric"
        autoComplete="off"
        placeholder="—"
        value={value}
        onChange={(event) => setValue(event.target.value.trim())}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className="w-10"
      />
      <LiveSlot>
        {error && (
          <span id={`${id}-error`} className="flex items-center gap-1 text-level1">
            <ErrorMark className="size-3.5 shrink-0" />
            {error}
          </span>
        )}
      </LiveSlot>
      <Button look="secondary" size="sm" type="submit" disabled={!value || Boolean(error)}>
        Set
      </Button>
    </form>
  )
}

const SIDE_WORD = { long: 'Long', short: 'Short', buy: 'Buy', sell: 'Sell' } as const

const side = (direction: keyof typeof SIDE_WORD) => (
  <span className={direction === 'long' || direction === 'buy' ? 'text-bid' : 'text-ask'}>{SIDE_WORD[direction]}</span>
)

type Managed = { open: boolean; onOpenChange: (open: boolean) => void; panel: ReactNode }

function Positions({
  rows,
  orders,
  price,
  size,
  caps,
  old,
  unit,
  current,
  viewOrders,
  manage,
}: {
  rows: readonly Position[]
  orders: readonly OpenOrder[]
  price: (symbol: string, value: string) => string
  size: (symbol: string, value: string) => string
  caps: Capabilities | null
  old: boolean
  unit: (p: Position) => string
  current: string | null
  viewOrders: () => void
  manage: (p: Position, from: 'tpsl' | 'close') => Managed
}) {
  const washing = useChangedKeys(rows, positionKey, positionSize)
  const trigger = (position: Position, from: 'tpsl' | 'close', button: ReactElement) => {
    const managed = manage(position, from)
    return managed.panel ? (
      <Anchored open={managed.open} onOpenChange={managed.onOpenChange} trigger={button}>
        {managed.panel}
      </Anchored>
    ) : (
      button
    )
  }
  const columns: Column<Position>[] = [
    { header: 'Market', cell: (position) => position.symbol },
    {
      header: 'Side',
      cell: (position) =>
        washing.has(positionKey(position)) ? (
          <span className="text-level1">{SIDE_WORD[position.side]}</span>
        ) : (
          side(position.side)
        ),
      words: true,
    },
    { header: 'Size', cell: (position) => `${size(position.symbol, position.size)} ${unit(position)}`.trim() },
    { header: 'Entry', cell: (position) => price(position.symbol, position.entry) },
    { header: 'Mark', cell: (position) => (position.mark ? price(position.symbol, position.mark) : '—') },
    { header: 'PnL', cell: (position) => formatSigned(Number(position.unrealizedPnl)) },
    {
      header: 'ROE',
      cell: (position) => {
        const roe = roeOf(position, Number(position.unrealizedPnl))
        return roe === null ? '—' : formatPct(roe)
      },
    },
    { header: 'Liq.', cell: (position) => (position.liquidation ? price(position.symbol, position.liquidation) : '—') },
    {
      header: 'TP / SL',
      left: true,
      cell: (position) => {
        const tp = caps && armedLeg(orders, position.symbol, 'tp', caps)
        const sl = caps && armedLeg(orders, position.symbol, 'sl', caps)
        const text = (leg: OpenOrder | null | undefined) => (leg?.px ? price(position.symbol, leg.px) : '—')
        const sized = sizedLegs(orders, position.symbol, 'tp') + sizedLegs(orders, position.symbol, 'sl')
        if (!tp && !sl && sized > 0)
          return (
            <Button look="row" className="-ml-1.5 flex h-6 items-center gap-2 rounded-sm px-1.5" onClick={viewOrders}>
              <MiniRuler position={position} tp={null} sl={null} />
              <span className="text-level3">
                View<span className="sr-only"> {position.symbol} take profit and stop loss</span> orders
              </span>
            </Button>
          )
        return trigger(
          position,
          'tpsl',
          <Button
            look="row"
            disabled={old}
            className="-ml-1.5 flex h-6 items-center gap-2 rounded-sm px-1.5 disabled:opacity-40 aria-expanded:bg-option-hover"
          >
            <MiniRuler position={position} tp={tp?.px ?? null} sl={sl?.px ?? null} />
            {tp || sl ? (
              <span className="num text-level1">
                <span className="sr-only">{position.symbol} take profit and stop loss </span>
                {text(tp)} / {text(sl)}
              </span>
            ) : (
              <span className="text-level3 in-aria-expanded:text-level2">
                Add TP/SL<span className="sr-only"> to {position.symbol}</span>
              </span>
            )}
          </Button>,
        )
      },
    },
    {
      header: '',
      words: true,
      cell: (position) =>
        trigger(
          position,
          'close',
          <Button look="secondary" size="sm">
            Close
          </Button>,
        ),
    },
  ]
  return (
    <Table
      rows={rows}
      rowKey={positionKey}
      columns={columns}
      empty="No open positions."
      rowClass={(position) =>
        `${washing.has(positionKey(position)) ? 'wash wash-lift' : ''} ${current === position.symbol ? 'bg-raised text-level1' : ''}`
      }
    />
  )
}

const positionKey = (position: Position) => position.symbol
const positionSize = (position: Position) => `${position.side} ${position.size}`

const MINI = { width: 64, inset: 3 } as const

function MiniRuler({ position, tp, sl }: { position: Position; tp: string | null; sl: string | null }) {
  const now = Number(position.mark ?? position.entry)
  const entry = Number(position.entry)
  const legs = [tp, sl].flatMap((leg) => (leg === null ? [] : [Number(leg)]))
  const [low, high] = domainOf(now, [entry, ...legs], null)
  const toX = (price: number) =>
    MINI.inset + Math.min(1, Math.max(0, (price - low) / (high - low))) * (MINI.width - MINI.inset * 2)
  return (
    <svg aria-hidden width={MINI.width} height={14} viewBox={`0 0 ${MINI.width} 14`} className="shrink-0">
      <rect x={0.5} y={5} width={MINI.width - 1} height={4} rx={2} className="fill-inset stroke-edge" />
      {legs.map((price) => (
        <rect
          key={price}
          x={Math.min(toX(entry), toX(price))}
          y={5}
          width={Math.abs(toX(price) - toX(entry))}
          height={4}
          className={pnlAt(position, price) >= 0 ? 'fill-bid/55' : 'fill-ask/55'}
        />
      ))}
      <line x1={toX(entry)} x2={toX(entry)} y1={2} y2={12} className="stroke-level3" />
      <circle cx={toX(now)} cy={7} r={2.5} className="fill-level1" />
    </svg>
  )
}

function TrailTerms({
  order,
  trail,
  price,
  quote,
}: {
  order: OpenOrder
  trail: Trail
  price: (symbol: string, value: string) => string
  quote: string | undefined
}) {
  const distance =
    'pct' in trail.retracement
      ? `${trail.retracement.pct}%`
      : [groupedAmount(trail.retracement.px), quote].filter(Boolean).join(' ')
  const [lead, at] =
    order.px !== null
      ? ['Stops at', price(order.symbol, order.px)]
      : trail.activation !== null
        ? ['Activates', price(order.symbol, trail.activation)]
        : [null, null]
  return (
    <span className="tabular-nums">
      {lead && (
        <>
          <span className="text-level3">{lead}</span> {at}
          <span className="text-level3"> · trails</span>
        </>
      )}
      {!lead && <span className="text-level3">Trails</span>} {distance}
    </span>
  )
}

function Orders({
  rows,
  price,
  quote,
  size,
  current,
  old,
  busy,
  onCancel,
  move,
}: {
  rows: readonly OpenOrder[]
  price: (symbol: string, value: string) => string
  quote: (symbol: string) => string | undefined
  size: (o: OpenOrder) => string
  current: OrderRef | null
  old: boolean
  busy: (o: OpenOrder) => boolean
  onCancel: (o: OpenOrder) => void
  move: (o: OpenOrder) => Managed
}) {
  const [now] = useState(() => Date.now())
  const columns: Column<OpenOrder>[] = [
    { header: 'Market', cell: (order) => order.symbol },
    { header: 'Side', cell: (order) => side(order.side), words: true },
    { header: 'Type', cell: (order) => orderKindLabel(order.kind), words: true, left: true },
    {
      header: 'Price',
      cell: (order) =>
        order.trail ? (
          <TrailTerms order={order} trail={order.trail} price={price} quote={quote(order.symbol)} />
        ) : order.px === null ? (
          'market'
        ) : (
          <>
            {price(order.symbol, order.px)}
            {order.exit !== null && <span className="text-level3"> trigger</span>}
          </>
        ),
    },
    { header: 'Size', cell: size },
    { header: 'Reduce', cell: (order) => (order.reduceOnly ? 'yes' : ''), words: true },
    {
      header: 'Placed',
      cell: (order) => <span className="text-level3">{order.placedAt ? formatAgo(order.placedAt, now) : '—'}</span>,
    },
    {
      header: '',
      words: true,
      cell: (order) => {
        const managed = move(order)
        const moveButton = (
          <Button look="secondary" size="sm" disabled={old}>
            Move
          </Button>
        )
        return (
          <span className="inline-flex items-center gap-2.5">
            {isMovable(order) && managed.panel ? (
              <Anchored open={managed.open} onOpenChange={managed.onOpenChange} trigger={moveButton}>
                {managed.panel}
              </Anchored>
            ) : null}
            {order.cancelable && (
              <Button look="quiet" focusableWhenDisabled disabled={busy(order)} onClick={() => onCancel(order)}>
                Cancel
              </Button>
            )}
          </span>
        )
      },
    },
  ]
  return (
    <Table
      rows={rows}
      rowKey={(order) => order.ref}
      columns={columns}
      empty="No open orders."
      rowClass={(order) => (current === order.ref ? 'bg-raised text-level1' : '')}
    />
  )
}

function Fills({ rows }: { rows: readonly Fill[] }) {
  const columns: Column<Fill>[] = [
    { header: 'Market', cell: (fill) => fill.symbol },
    { header: 'Side', cell: (fill) => side(fill.side), words: true },
    { header: 'Price', cell: (fill) => fill.px },
    { header: 'Size', cell: (fill) => fill.size },
    { header: 'Fee', cell: (fill) => fill.fee },
    { header: 'Time', cell: (fill) => new Date(fill.time).toLocaleTimeString('en-GB') },
  ]
  return <Table rows={rows} rowKey={(fill) => fill.id} columns={columns} empty="No fills yet." />
}
