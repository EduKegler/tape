import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { useForm } from '@tanstack/react-form'
import { Link } from '@tanstack/react-router'
import { useSelector } from '@tanstack/react-store'
import { shallow } from '@tanstack/store'
import { useQuery } from '@tanstack/react-query'
import { formatNotional, formatPx, formatQty, parseQty, toPx } from '@tape/core/fixed'
import { VENUE_IDS, marketKey } from '@tape/core/ids'
import type { Base, VenueId } from '@tape/core/ids'
import type { MarketSpec } from '@tape/core/market'
import {
  buildIntent,
  checkCount,
  checkPrice,
  checkRetracement,
  checkShare,
  checkSize,
  checkSkew,
  isDraftField,
  splitSize,
  takeProfitField,
} from '@tape/trade/intent'
import type { DraftField, TakeProfitDraft } from '@tape/trade/intent'
import { apportion } from '@tape/trade/scale-order'
import type { Slice } from '@tape/trade/scale-order'
import { estimateLiquidation } from '@tape/trade/liquidation'
import type { Entry } from '@tape/trade/liquidation'
import { accountKey, isTif, toBps } from '@tape/trade/types'
import type { AccountRef, Capabilities, Side, Tif } from '@tape/trade/types'
import type { MarginReading, TradeSession } from '#/trade/hooks'
import { useAccountView, useMarginReading, useTradeCommands, useTradeSession } from '#/trade/hooks'
import { sendsOrders } from '#/trade/config'
import { useFrame, useFrameEffect } from '#/client/hooks'
import { ConnectButton, useConnectFlow } from '#/wallet/Connect'
import { NETWORK, VENUES } from '#/site'
import { ErrorMark } from './ErrorMark'
import { EnableTrading } from './EnableTrading'
import { groupThousands, groupedAmount } from './format'
import { Panel, Segmented } from './Panel'
import { STALE_AFTER_MS } from './panel-state'
import { TopicStatus } from './PanelStatus'
import { Button, Checkbox, Input, Select } from './primitives'
import { marketQuery } from './queries'
import { OrderNote, RefusalNote } from './TradeNote'
import { markSent, proposedPrice, sentDrafts, SLIPPAGE_STEPS, slippageBps } from './ticket-store'
import { HOLDS, PHASE_LABEL, phaseOf } from './ticket-phase'
import type { Phase } from './ticket-phase'
import { FIELD_LABEL, fixText, hasLabel, takeProfitLabel } from './ticket-fields'
import { averageEntry, scaleLegs, singleEntry } from './ticket-preview'
import type { Kind } from './ticket-preview'

const plain = (px: string | undefined) => (px ? px.replaceAll(',', '') : '')
type SendingSession = Exclude<TradeSession, { readonly status: 'read-only' }>
const DEFAULT_VALUES = {
  price: '',
  size: '',
  tif: 'gtc' as Tif,
  reduceOnly: false,
  takeProfits: [{ price: '', share: '100' }] as TakeProfitDraft[],
  stopLoss: '',
  start: '',
  end: '',
  count: '5',
  skew: '1',
  retracement: '',
  retracementUnit: 'pct' as 'pct' | 'px',
  activation: '',
}
type TicketValues = typeof DEFAULT_VALUES
const NO_CAPS: Capabilities = {
  tif: ['gtc', 'ioc', 'post-only'],
  triggers: null,
  leverage: false,
  scaleOrders: 0,
  trailingStop: false,
  restingReduceOnly: true,
  wholeExits: true,
}
const NO_ERRORS: Partial<Record<DraftField, string>> = {}
type FieldShape = {
  readonly name: string
  readonly state: { readonly meta: { readonly isTouched: boolean; readonly errors: readonly (string | undefined)[] } }
}
const draftField = (name: string): DraftField | null => {
  const row = /^takeProfits\[(\d+)\]\.price$/.exec(name)
  if (row) return takeProfitField(Number(row[1]))
  return hasLabel(name) && name !== 'takeProfits' ? name : null
}
const fieldLabel = (field: DraftField, takeProfits: number) =>
  hasLabel(field) ? FIELD_LABEL[field] : takeProfitLabel(Number(field.slice(10)) - 1, takeProfits)
const evenShares = (count: number) =>
  apportion(
    100,
    Array.from({ length: count }, () => 1),
  ).map(String)
const takesExits = (kind: Kind) => kind === 'limit' || kind === 'market'
const TIF_LABEL: Record<Tif, string> = {
  gtc: 'Good til canceled',
  ioc: 'Immediate or cancel',
  'post-only': 'Post only',
}

export function Ticket({ venue, base, group }: { venue: VenueId; base: Base; group: string }) {
  const specs = useQuery(marketQuery(venue, base))
  const spec = specs.data ?? undefined
  const session = useTradeSession(venue)
  if (session.status === 'read-only')
    return (
      <Panel title="Order ticket" tone="ticket">
        <ReadOnly venue={venue} base={base} />
      </Panel>
    )
  const note = (
    <span className="ml-auto flex min-w-0 items-baseline gap-2">
      <TopicStatus
        topic={{ kind: 'book', market: marketKey(venue, base), group }}
        ageLimit
        error={specs.isError ? 'Could not load market rules.' : null}
        onRetry={() => void specs.refetch()}
      />
      <span className="shrink-0 text-xs text-level3">
        {session.status === 'unavailable' ? null : NETWORK === 'testnet' ? 'Testnet' : 'Mainnet'}
      </span>
    </span>
  )
  return (
    <Panel title="Order ticket" tone="ticket" bare>
      {spec ? (
        <TicketForm
          key={`${spec.key}:${'ref' in session ? session.ref.owner : ''}`}
          spec={spec}
          group={group}
          session={session}
          note={note}
        />
      ) : (
        <div className="flex flex-col gap-2 p-3 max-lg:min-h-125">
          {note}
          <p className="text-level3">{specs.isError ? 'Market rules unavailable.' : 'Loading market rules…'}</p>
        </div>
      )}
    </Panel>
  )
}

function ReadOnly({ venue, base }: { venue: VenueId; base: Base }) {
  const sending = VENUE_IDS.find(sendsOrders)
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-5 text-center">
      <p className="text-lg font-semibold text-level1">Read only</p>
      <p className="text-sm text-level2">You can't trade on {VENUES[venue].label} in Tape.</p>
      {sending && (
        <Link
          to="/$venue/$base"
          params={{ venue: sending, base }}
          search={(search) => search}
          className="rounded-md bg-option px-3 py-2 text-sm font-medium text-level1 hover:bg-option-hover"
        >
          Trade on {VENUES[sending].label}
        </Link>
      )}
    </div>
  )
}

const NOTHING_SENT: ReturnType<typeof useTradeCommands>['last'] = {
  outcome: null,
  error: null,
  pending: false,
  command: null,
  lookup: null,
}

function TicketForm({
  spec,
  group,
  session,
  note,
}: {
  spec: MarketSpec
  group: string
  session: SendingSession
  note: ReactNode
}) {
  const [side, setSide] = useState<Side>('buy')
  const [kind, setKind] = useState<Kind>('limit')
  const [refusal, setRefusal] = useState<{ readonly draft: string; readonly detail: string } | null>(null)
  const reduceOnlyOutsideTrailing = useRef(false)
  const fieldsRef = useRef<HTMLFieldSetElement>(null)
  const submitRef = useRef<HTMLButtonElement>(null)
  const [protect, setProtect] = useState(false)
  const touch = useFrame(
    { kind: 'book', market: spec.key, group },
    (frame) => ({ bid: plain(frame?.touch.bid), ask: plain(frame?.touch.ask) }),
    shallow,
  )
  const near = side === 'buy' ? touch.bid : touch.ask
  const far = side === 'buy' ? touch.ask : touch.bid
  const [mountedAt] = useState(() => Date.now())
  const proposed = useSelector(proposedPrice, (proposal) => (proposal && proposal.at >= mountedAt ? proposal : null))
  const slippage = useSelector(slippageBps, (state) => state)
  const ref = session.status === 'ready' || session.status === 'setup' ? session.ref : null
  const caps = session.status === 'ready' || session.status === 'setup' ? session.capabilities : null
  const triggerOrders = caps?.triggers?.orders ?? 0
  const canSend = session.status === 'ready' || (session.status === 'setup' && session.keyed)
  const { run, last, inFlight } = useTradeCommands(ref, 'ticket')
  const placing = inFlight.some((command) => command?.kind === 'place')
  const here = last.command?.kind === 'place' && last.command.intent.spec.key === spec.key ? last : NOTHING_SENT
  const sent = useSelector(sentDrafts, (drafts) => (ref ? (drafts[accountKey(ref)] ?? null) : null))
  const draftOf = (values: object) => JSON.stringify([spec.key, side, kind, protect, values])
  const margin = useMarginReading(ref, spec.venueSymbol)
  const build = (value: TicketValues) => {
    const exits = protect && takesExits(kind)
    const rows = value.takeProfits
    return buildIntent(
      spec,
      {
        ...value,
        takeProfits: !exits || (rows.length === 1 && !rows[0]?.price) ? [] : rows,
        stopLoss: exits ? value.stopLoss : '',
        side,
        kind,
        slippage,
        bid: touch.bid,
        ask: touch.ask,
      },
      caps ?? NO_CAPS,
    )
  }
  const form = useForm({
    defaultValues: DEFAULT_VALUES,
    onSubmit: ({ value }) => {
      if (!ref || !canSend || HOLDS.has(phaseOf(here, placing, sent, draftOf(value)))) return
      const result = build(value)
      if (!result.ok) {
        setRefusal({
          draft: draftOf(value),
          detail: Object.entries(result.errors)
            .map(
              ([field, message]) =>
                `${isDraftField(field) ? fieldLabel(field, value.takeProfits.length) : field}: ${message}`,
            )
            .join('; '),
        })
        return
      }
      if (!run({ kind: 'place', intent: result.intent })) return
      if (fieldsRef.current?.contains(document.activeElement)) submitRef.current?.focus()
      setRefusal(null)
      markSent(accountKey(ref), draftOf(value))
    },
  })

  const drafted = useSelector(
    form.store,
    (state): Partial<Record<DraftField, string>> => {
      const result = build(state.values)
      return result.ok ? NO_ERRORS : result.errors
    },
    { compare: shallow },
  )
  const amountTouched = useSelector(
    form.store,
    (state) => state.fieldMeta.price?.isTouched === true || state.fieldMeta.size?.isTouched === true,
  )
  const tifId = useId()
  const fieldError = (field: FieldShape) => {
    if (!field.state.meta.isTouched) return undefined
    const own = field.state.meta.errors[0]
    if (own) return own
    const name = draftField(field.name)
    return name ? drafted[name] : undefined
  }

  const book = useRef<{ readonly live: boolean; readonly at: number | null }>({ live: false, at: null })
  useFrameEffect({ kind: 'book', market: spec.key, group }, (frame) => {
    book.current = { live: frame.status === 'live', at: frame.liveAt }
  })
  const [priceNote, setPriceNote] = useState<string | null>(null)
  useEffect(() => {
    if (!proposed) return
    form.setFieldValue('price', proposed.price)
    setPriceNote(oldBookNote(book.current, proposed.at))
  }, [proposed, form])

  return (
    <form
      className="flex h-full min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <div
        // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- axe's scrollable-region-focusable: while the fields are disabled the keyboard scrolls the ticket from here
        tabIndex={placing || here.pending ? 0 : undefined}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto"
      >
        <fieldset ref={fieldsRef} disabled={placing || here.pending} className="flex min-w-0 grow flex-col gap-3 p-3">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-inset p-1">
            {(['buy', 'sell'] as const).map((choice) => (
              <Button
                key={choice}
                look={choice === 'buy' ? 'side-buy' : 'side-sell'}
                aria-pressed={side === choice}
                onClick={() => setSide(choice)}
              >
                {choice === 'buy' ? 'Buy / Long' : 'Sell / Short'}
              </Button>
            ))}
          </div>
          <div className="-mx-3 flex min-h-9 flex-wrap items-center justify-between gap-x-1 border-b border-rule px-3">
            <Segmented
              tabs="snug"
              label="Order type"
              value={kind}
              onChange={(nextKind) => {
                if (nextKind === 'trailing' && kind !== 'trailing') {
                  reduceOnlyOutsideTrailing.current = form.getFieldValue('reduceOnly')
                  form.setFieldValue('reduceOnly', true)
                } else if (kind === 'trailing' && nextKind !== 'trailing')
                  form.setFieldValue('reduceOnly', reduceOnlyOutsideTrailing.current)
                setKind(nextKind)
                if (nextKind === 'scale' && form.getFieldValue('tif') === 'ioc') form.setFieldValue('tif', 'gtc')
              }}
              options={[
                { value: 'limit', label: 'Limit' },
                { value: 'market', label: 'Market' },
                ...(caps?.scaleOrders ? [{ value: 'scale' as const, label: 'Scale' }] : []),
                ...(caps?.trailingStop ? [{ value: 'trailing' as const, label: 'Trailing stop' }] : []),
              ]}
            />
            {note}
          </div>
          {kind === 'trailing' && (
            <div className="flex flex-col gap-2">
              <form.Field name="retracementUnit">
                {(unit) => (
                  <>
                    <form.Field
                      name="retracement"
                      validators={{
                        onChangeListenTo: ['retracementUnit'],
                        onChange: ({ value }) => checkRetracement(spec, form.getFieldValue('retracementUnit'), value),
                      }}
                    >
                      {(field) => (
                        <Input
                          label={`${FIELD_LABEL.retracement} (${unit.state.value === 'pct' ? '%' : spec.quote})`}
                          name={field.name}
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={field.handleChange}
                          error={fieldError(field)}
                          hint={<span className="text-level3">From the best price</span>}
                          hintDescribes
                          required
                        />
                      )}
                    </form.Field>
                    <Segmented
                      label="Retracement in"
                      value={unit.state.value}
                      onChange={unit.handleChange}
                      options={[
                        { value: 'pct', label: 'Percent' },
                        { value: 'px', label: spec.quote },
                      ]}
                    />
                  </>
                )}
              </form.Field>
              <form.Field
                name="activation"
                validators={{ onChange: ({ value }) => (value ? checkPrice(spec, value) : undefined) }}
              >
                {(field) => (
                  <Input
                    label={`${FIELD_LABEL.activation} (${spec.quote})`}
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                    error={fieldError(field)}
                    hint={<span className="text-level3">Empty to trail at once</span>}
                    hintDescribes
                  />
                )}
              </form.Field>
            </div>
          )}
          {kind === 'limit' && (
            <form.Field name="price" validators={{ onChange: ({ value }) => checkPrice(spec, value) }}>
              {(field) => (
                <Input
                  label={`Price (${spec.quote})`}
                  unit={spec.quote}
                  name={field.name}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(value) => {
                    setPriceNote(null)
                    field.handleChange(value)
                  }}
                  error={fieldError(field)}
                  warning={priceNote}
                  messageLine
                  required
                  hint={
                    near ? (
                      <Button
                        look="quiet"
                        onClick={() => {
                          setPriceNote(null)
                          field.handleChange(near)
                        }}
                      >
                        {side === 'buy' ? 'Bid' : 'Ask'} <span className="num">{groupThousands(near)}</span>
                      </Button>
                    ) : null
                  }
                />
              )}
            </form.Field>
          )}
          {kind === 'scale' && (
            <div className="grid grid-cols-2 gap-2">
              {(['start', 'end'] as const).map((name) => (
                <form.Field key={name} name={name} validators={{ onChange: ({ value }) => checkPrice(spec, value) }}>
                  {(field) => (
                    <Input
                      label={FIELD_LABEL[name]}
                      required
                      name={field.name}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      error={fieldError(field)}
                      hint={
                        near ? (
                          <Button look="quiet" onClick={() => field.handleChange(near)}>
                            {side === 'buy' ? 'Bid' : 'Ask'}
                          </Button>
                        ) : null
                      }
                    />
                  )}
                </form.Field>
              ))}
              <form.Field
                name="count"
                validators={{ onChange: ({ value }) => checkCount(value, caps?.scaleOrders ?? 0) }}
              >
                {(field) => (
                  <Input
                    label={FIELD_LABEL.count}
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                    error={fieldError(field)}
                    hint={<span className="text-level3">Up to {caps?.scaleOrders}</span>}
                    hintDescribes
                    required
                  />
                )}
              </form.Field>
              <form.Field name="skew" validators={{ onChange: ({ value }) => checkSkew(value) }}>
                {(field) => (
                  <Input
                    label={FIELD_LABEL.skew}
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                    error={fieldError(field)}
                    hint={<span className="text-level3">Last over first</span>}
                    hintDescribes
                    required
                  />
                )}
              </form.Field>
            </div>
          )}
          <form.Field name="size" validators={{ onChange: ({ value }) => checkSize(spec, value) }}>
            {(field) => (
              <Input
                label={`${kind === 'scale' ? 'Total size' : 'Size'} (${spec.base})`}
                unit={spec.base}
                hintDescribes
                required
                name={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={field.handleChange}
                error={fieldError(field)}
                hint={
                  <span className="text-level3">
                    Step <span className="num">{formatQty(spec.step, spec.scale)}</span>
                  </span>
                }
              />
            )}
          </form.Field>
          {kind === 'trailing' ? null : kind !== 'market' ? (
            <form.Field name="tif">
              {(field) => (
                <div className="flex flex-col gap-1 text-sm">
                  <label htmlFor={tifId} className="text-xs text-level3">
                    Time in force
                  </label>
                  <Select
                    size="field"
                    id={tifId}
                    name="tif"
                    error={amountTouched ? drafted.tif : undefined}
                    value={field.state.value}
                    onChange={(value) => {
                      if (isTif(value)) field.handleChange(value)
                    }}
                  >
                    {(caps?.tif ?? (['gtc', 'ioc', 'post-only'] as const))
                      .filter((tif) => kind !== 'scale' || tif !== 'ioc')
                      .map((tif) => (
                        <option key={tif} value={tif}>
                          {TIF_LABEL[tif]}
                        </option>
                      ))}
                  </Select>
                </div>
              )}
            </form.Field>
          ) : (
            <SlippageField />
          )}
          <form.Field name="reduceOnly">
            {(field) => (
              <Checkbox
                label="Reduce only"
                name="reduceOnly"
                checked={field.state.value}
                onChange={(checked) => field.handleChange(checked)}
              />
            )}
          </form.Field>
          {caps?.triggers && takesExits(kind) && (
            <Checkbox label="Take profit and stop loss" name="protect" checked={protect} onChange={setProtect} />
          )}
          {caps?.triggers && takesExits(kind) && protect && (
            <div className="flex flex-col gap-2">
              <form.Field name="takeProfits" mode="array">
                {(rows) => {
                  const count = rows.state.value.length
                  const reshare = (next: number) =>
                    evenShares(next).forEach((share, index) => form.setFieldValue(`takeProfits[${index}].share`, share))
                  return (
                    <>
                      {rows.state.value.map((_, index) => (
                        // eslint-disable-next-line @eslint-react/no-array-index-key -- TanStack Form names array fields by index, so a row is its index
                        <div key={index} className="flex items-end gap-2">
                          <div className="min-w-0 flex-1">
                            <form.Field
                              name={`takeProfits[${index}].price`}
                              validators={{ onChange: ({ value }) => (value ? checkPrice(spec, value) : undefined) }}
                            >
                              {(field) => (
                                <Input
                                  label={takeProfitLabel(index, count)}
                                  name={field.name}
                                  value={field.state.value}
                                  onBlur={field.handleBlur}
                                  onChange={field.handleChange}
                                  error={fieldError(field)}
                                  hint={null}
                                />
                              )}
                            </form.Field>
                          </div>
                          {count > 1 && (
                            <div className="w-20 shrink-0">
                              <form.Field
                                name={`takeProfits[${index}].share`}
                                validators={{ onChange: ({ value }) => checkShare(value) }}
                              >
                                {(field) => (
                                  <Input
                                    label={`Size ${index + 1} (%)`}
                                    required
                                    name={field.name}
                                    value={field.state.value}
                                    onBlur={field.handleBlur}
                                    onChange={field.handleChange}
                                    error={fieldError(field)}
                                    hint={null}
                                  />
                                )}
                              </form.Field>
                            </div>
                          )}
                          {count > 1 && (
                            <Button
                              look="quiet"
                              className="h-9 shrink-0 pb-3"
                              aria-label={`Remove take profit ${index + 1}`}
                              onClick={() => {
                                rows.removeValue(index)
                                reshare(count - 1)
                              }}
                            >
                              Remove
                            </Button>
                          )}
                        </div>
                      ))}
                      <form.Subscribe selector={(state) => state.values.stopLoss !== ''}>
                        {(withStop) =>
                          count + (withStop ? 1 : 0) < triggerOrders ? (
                            <Button
                              look="quiet-split"
                              className="self-start"
                              onClick={() => {
                                rows.pushValue({ price: '', share: '' })
                                reshare(count + 1)
                              }}
                            >
                              Add take profit
                            </Button>
                          ) : null
                        }
                      </form.Subscribe>
                    </>
                  )
                }}
              </form.Field>
              <form.Field
                name="stopLoss"
                validators={{ onChange: ({ value }) => (value ? checkPrice(spec, value) : undefined) }}
              >
                {(field) => (
                  <Input
                    label="Stop loss"
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                    error={fieldError(field)}
                    hint={null}
                  />
                )}
              </form.Field>
            </div>
          )}
          <form.Subscribe selector={(state) => state.values}>
            {(values) => {
              const legs = scaleLegs(spec, kind, side, values, caps?.scaleOrders ?? 0)
              return (
                <>
                  {legs && <ScaleLegs spec={spec} legs={legs} />}
                  {protect && takesExits(kind) && values.takeProfits.length > 1 && (
                    <TakeProfitSplit spec={spec} size={values.size} rows={values.takeProfits} />
                  )}
                </>
              )
            }}
          </form.Subscribe>
        </fieldset>
      </div>
      <div className="flex shrink-0 flex-col gap-2 p-3">
        <form.Subscribe selector={(state) => [state.values, state.canSubmit, invalidFields(state.fieldMeta)] as const}>
          {([values, canSubmit, invalid]) => {
            const legs = scaleLegs(spec, kind, side, values, caps?.scaleOrders ?? 0)
            const px =
              kind === 'market' || kind === 'trailing' ? far : checkPrice(spec, values.price) ? '' : values.price
            const entry = legs ? averageEntry(spec, side, legs) : singleEntry(spec, side, px, values.size)
            const total = entry ? formatNotional(entry.notional, spec.scale) : null
            const summary =
              (kind === 'limit' || kind === 'market') && values.size && !checkSize(spec, values.size)
                ? kind === 'market'
                  ? `${values.size} ${spec.base} at market on ${VENUES[spec.venue].label}`
                  : px && `${values.size} ${spec.base} at ${groupThousands(px)} on ${VENUES[spec.venue].label}`
                : ''
            return (
              <>
                <dl className="grid grid-cols-2 items-baseline gap-y-1.5 text-sm">
                  <dt className="text-level3">Notional</dt>
                  <dd className="text-right font-medium text-level1">
                    {total ? (
                      <>
                        <span className="num">{total}</span> {spec.quote}
                      </>
                    ) : (
                      '—'
                    )}
                  </dd>
                  {margin.status !== 'no-estimate' && (
                    <>
                      <dt className="text-level3">Est. liquidation</dt>
                      <dd className="text-right text-level1">{liquidationText(spec, margin, entry)}</dd>
                    </>
                  )}
                  {ref && <VenueAvailable account={ref} />}
                </dl>
                {refusal && refusal.draft === draftOf(values) && <RefusalNote detail={refusal.detail} />}
                <OrderNote
                  error={here.command ? here.error : null}
                  outcome={here.command ? here.outcome : null}
                  lookup={here.command ? here.lookup : null}
                />
                <SubmitArea
                  submitRef={submitRef}
                  summary={summary}
                  session={session}
                  side={side}
                  base={spec.base}
                  phase={phaseOf(here, placing, sent, draftOf(values))}
                  onAskAgain={here.lookup?.askAgain ?? null}
                  canSubmit={canSubmit && canSend}
                  fix={invalid ? fixText(invalid, values.takeProfits.length) : null}
                />
              </>
            )
          }}
        </form.Subscribe>
      </div>
    </form>
  )
}

function oldBookNote(book: { readonly live: boolean; readonly at: number | null }, now: number): string | null {
  if (book.at === null || (book.live && now - book.at <= STALE_AFTER_MS)) return null
  const seconds = Math.max(0, Math.floor((now - book.at) / 1000))
  const age = seconds < 120 ? `${seconds} s` : `${Math.round(seconds / 60)} min`
  return `Book ${age} old. Check the market.`
}

function ScaleLegs({ spec, legs }: { spec: MarketSpec; legs: readonly Slice[] }) {
  return (
    <ol aria-label="Scale orders" className="num flex max-h-40 shrink-0 flex-col gap-0.5 overflow-y-auto text-sm">
      {legs.map((leg) => (
        <li key={leg.px} className="flex justify-between">
          <span className="text-level3">{formatPx(leg.px, spec.scale)}</span>
          <span className="text-level1">{formatQty(leg.size, spec.scale)}</span>
        </li>
      ))}
    </ol>
  )
}

function TakeProfitSplit({ spec, size, rows }: { spec: MarketSpec; size: string; rows: readonly TakeProfitDraft[] }) {
  if (checkSize(spec, size) || rows.some((row) => checkShare(row.share))) return null
  const shares = rows.map((row) => Number(row.share))
  const total = shares.reduce((sum, share) => sum + share, 0)
  if (total !== 100)
    return (
      <p className="flex gap-1.5 text-sm text-level1">
        <ErrorMark />
        Sizes add up to {total}%, not 100%
      </p>
    )
  const sizes = splitSize(spec, parseQty(size, spec.scale), shares)
  return (
    <ol aria-label="Take profit sizes" className="flex flex-col gap-0.5 text-sm">
      {rows.map((row, index) => (
        // eslint-disable-next-line @eslint-react/no-array-index-key -- TanStack Form names array fields by index, so a row is its index
        <li key={index} className="flex justify-between">
          <span className={row.price ? 'num text-level3' : 'text-level3'}>
            {row.price || `Take profit ${index + 1}`}
          </span>
          <span className="num text-level1">{formatQty(sizes[index]!, spec.scale)}</span>
        </li>
      ))}
    </ol>
  )
}

function liquidationText(spec: MarketSpec, margin: MarginReading, entry: Entry | null): ReactNode {
  if (margin.status !== 'known' || !entry) return '—'
  const liq = estimateLiquidation(margin.state, entry)
  switch (liq.kind) {
    case 'price':
      return (
        <span className="num">
          {formatPx(toPx(Math.round(liq.px * 10 ** spec.scale.px)), spec.scale)} {spec.quote}
        </span>
      )
    case 'none':
      return 'None'
    case 'insufficient-margin':
      return 'Not enough margin'
    case 'unsupported':
      return liq.reason
  }
}

function invalidFields(meta: Record<string, { readonly errors?: readonly unknown[] } | undefined>): string | null {
  const names = Object.entries(meta)
    .filter(([, field]) => field?.errors?.some(Boolean))
    .map(([name]) => name)
  return names.length ? names.join(' ') : null
}

function SubmitArea({
  submitRef,
  session,
  side,
  base,
  phase,
  canSubmit,
  fix,
  summary,
  onAskAgain,
}: {
  submitRef: RefObject<HTMLButtonElement | null>
  summary: string
  session: SendingSession
  side: Side
  base: string
  phase: Phase
  canSubmit: boolean
  fix: string | null
  onAskAgain: (() => void) | null
}) {
  const fixId = useId()
  const summaryId = useId()
  const { landing } = useConnectFlow()
  const label = `${side === 'buy' ? 'Buy / Long' : 'Sell / Short'} ${base}`
  const why = fix && !canSubmit ? fixId : undefined
  const told = phase === 'idle' && summary ? summaryId : undefined
  const described = [why, told].filter(Boolean).join(' ') || undefined
  const button = (
    <>
      {why && (
        <p id={fixId} className="text-sm text-level2">
          {fix}
        </p>
      )}
      {phase === 'unanswered' ? (
        <Button
          look="secondary"
          size="lg"
          type="button"
          focusableWhenDisabled
          disabled={!onAskAgain}
          onClick={onAskAgain ?? undefined}
        >
          Ask again
        </Button>
      ) : phase === 'resend' ? (
        <Button
          ref={submitRef}
          look="secondary"
          size="lg"
          type="submit"
          focusableWhenDisabled
          disabled={!canSubmit}
          aria-describedby={why}
        >
          Send again: {label}
        </Button>
      ) : (
        <Button
          ref={submitRef}
          look={side === 'buy' ? 'buy' : 'sell'}
          type="submit"
          focusableWhenDisabled
          disabled={!canSubmit || HOLDS.has(phase)}
          aria-describedby={described}
          className="flex flex-col items-center justify-center gap-1"
        >
          <span>{PHASE_LABEL[phase] ?? label}</span>
          {told && (
            <span id={told} aria-hidden className="text-sm font-medium">
              {summary}
            </span>
          )}
        </Button>
      )}
    </>
  )
  const shown =
    landing === 'holding' && (session.status === 'setup' || session.status === 'ready')
      ? 'disconnected'
      : session.status

  function slot() {
    if (shown === 'disconnected') return <ConnectButton wide />
    switch (session.status) {
      case 'unavailable':
        return <p className="text-sm text-level3">{session.reason}.</p>
      case 'disconnected':
        return <ConnectButton wide />
      case 'setup':
        return (
          <>
            <EnableTrading session={session} />
            {session.keyed && button}
          </>
        )
      case 'ready':
        return button
    }
  }

  return <Arrival key={shown === 'disconnected' ? 'off' : 'on'}>{slot()}</Arrival>
}

function Arrival({ children }: { children: ReactNode }) {
  const { landing } = useConnectFlow()
  const [wiping, setWiping] = useState(landing === 'landing')
  return (
    <div className="relative">
      {wiping && (
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 hidden min-h-11 items-center justify-center rounded-md bg-ink text-base font-medium text-ink-contrast motion-safe:flex"
        >
          Connect wallet
        </div>
      )}
      <div
        className={`relative flex flex-col gap-2 ${wiping ? 'motion-safe:animate-wipe' : ''}`}
        onAnimationEnd={(event) => event.target === event.currentTarget && setWiping(false)}
      >
        {children}
      </div>
    </div>
  )
}

function VenueAvailable({ account }: { account: AccountRef }) {
  const { view } = useAccountView(account)
  return (
    <>
      <dt className="text-level3">Available</dt>
      <dd className="text-right font-medium text-level1">
        {view?.kind === 'live' ? (
          <>
            <span className="num">{groupedAmount(view.snapshot.available)}</span> USDC
          </>
        ) : (
          '—'
        )}
      </dd>
    </>
  )
}

function SlippageField() {
  const value = useSelector(slippageBps, (state) => state)
  return (
    <div className="flex items-center justify-between text-sm text-level3">
      Max slippage
      <Segmented
        label="Max slippage"
        value={String(value)}
        onChange={(next) => slippageBps.setState(() => toBps(Number(next)))}
        options={SLIPPAGE_STEPS.map((step) => ({ value: String(step), label: `${step / 100}%` }))}
      />
    </div>
  )
}
