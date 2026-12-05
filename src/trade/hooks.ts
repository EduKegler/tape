import { useState, useSyncExternalStore } from 'react'
import { queryOptions, skipToken, useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Mutation, MutationState, QueryClient } from '@tanstack/react-query'
import { UserRejectedRequestError, isAddress } from 'viem'
import type { VenueId } from '@tape/core/ids'
import { isRecord } from '@tape/core/json'
import { claim, release } from '@tape/trade/in-flight'
import { TRADING } from '@tape/trade'
import { TradeFailure, accountKey, sentOrders } from '@tape/trade/types'
import { isTradeVenue } from '@tape/trade/venue-ids'
import type {
  AccountRef,
  AccountView,
  Capabilities,
  Command,
  CommandOutcome,
  OrderLookup,
  SetupStep,
  StepId,
  StoredKey,
  TradeError,
  TradeVenueId,
  VenueContext,
} from '@tape/trade/types'
import { rejectionMessage, toEip1193, walletSigner } from '@tape/trade/wallet'
import type { MarginState } from '@tape/trade/liquidation'
import { useWalletConnection } from '#/wallet/connection'
import { commandResult, commandSent, report, track } from '#/analytics/track'
import { NETWORK } from '#/site'
import { switchOrAddChain } from '#/wallet/config'
import { keySlot, subscribeVault } from './vault'
import { TRADE_CONFIG, sendsOrders } from './config'

export type TradeSession =
  | { readonly status: 'read-only' }
  | { readonly status: 'unavailable'; readonly reason: string }
  | { readonly status: 'disconnected' }
  | {
      readonly status: 'setup'
      readonly ref: AccountRef
      readonly capabilities: Capabilities
      readonly steps: readonly SetupStep[] | undefined
      readonly keyed: boolean
      readonly enable: () => void
      readonly progress: StepId | null
      readonly error: TradeError | null
      readonly stepsError: TradeError | null
      readonly checking: boolean
      readonly retrySteps: () => void
    }
  | {
      readonly status: 'ready'
      readonly ref: AccountRef
      readonly capabilities: Capabilities
      readonly forget: KeyForget
    }

export interface KeyForget {
  /** The venue takes the key back on a wallet signature before the device forgets it. */
  readonly revokes: boolean
  readonly run: () => void
  readonly pending: boolean
  readonly error: TradeError | null
}

const ACCOUNT_POLL_MS = 10_000
const LOOKUP_DELAY_MS = 2_000

type SlotState = 'none' | `${StoredKey['status']}:${'keyed' | 'unkeyed'}`

export function tradeKeys(ref: AccountRef) {
  const all = ['trade', ref.venue, ref.network, ref.owner] as const
  return {
    all,
    account: [...all, 'account'] as const,
    steps: [...all, 'steps'] as const,
    command: [...all, 'command'] as const,
  }
}

export function contextFor(ref: AccountRef): VenueContext {
  return {
    ref,
    config: TRADE_CONFIG,
    keys: keySlot(ref, TRADING[ref.venue].secrets),
    fetch: (input, init) => fetch(input, init),
  }
}

export async function guard<T>(venue: TradeVenueId, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof TradeFailure) throw error
    if (isRecord(error) && error.code === UserRejectedRequestError.code)
      throw new TradeFailure(venue, { kind: 'wallet-rejected' })
    report(error, 'trade', true)
    throw new TradeFailure(venue, { kind: 'unexpected', detail: rejectionMessage(error) })
  }
}

function useRef(venue: VenueId): AccountRef | null {
  const owner = useWalletConnection().address?.toLowerCase()
  return owner && isAddress(owner) && isTradeVenue(venue) && sendsOrders(venue)
    ? { venue, network: NETWORK, owner }
    : null
}

function useSlot(ref: AccountRef | null): SlotState | null {
  return useSyncExternalStore(
    subscribeVault,
    (): SlotState | null => {
      if (!ref) return null
      const key = keySlot(ref, TRADING[ref.venue].secrets).read()
      return key ? `${key.status}:${key.secret === null ? 'unkeyed' : 'keyed'}` : 'none'
    },
    () => null,
  )
}

export function useTradeSession(venue: VenueId): TradeSession {
  const ref = useRef(venue)
  const slot = useSlot(ref)
  const client = useQueryClient()
  const { connector } = useWalletConnection()
  const [progress, setProgress] = useState<StepId | null>(null)
  const module = isTradeVenue(venue) ? TRADING[venue] : null
  const unavailable = module?.unavailable(NETWORK, TRADE_CONFIG) ?? null
  const linked = slot === 'linked:keyed'
  const steps = useQuery(
    queryOptions<readonly SetupStep[], TradeFailure>({
      queryKey: ref ? tradeKeys(ref).steps : ['trade', 'none'],
      queryFn:
        ref && !unavailable && !linked && slot !== null
          ? () => guard(ref.venue, () => TRADING[ref.venue].steps(contextFor(ref)))
          : skipToken,
      staleTime: 30_000,
    }),
  )
  const enable = useMutation<undefined, TradeFailure>({
    networkMode: 'always',
    mutationFn: async () => {
      const account = ref!
      const provider = toEip1193(await connector!.getProvider())
      const onStep = (step: StepId) => {
        setProgress(step)
        track({ event: 'trading_enable_step', venue: account.venue, step })
      }
      const run = () =>
        guard(account.venue, () =>
          TRADING[account.venue].enable(
            contextFor(account),
            walletSigner(provider, account.owner, switchOrAddChain),
            onStep,
          ),
        )
      await (typeof navigator !== 'undefined' && 'locks' in navigator
        ? navigator.locks.request(`tape:enable:${accountKey(account)}`, run)
        : run())
    },
    onMutate: () => {
      if (ref) track({ event: 'trading_enable_started', venue: ref.venue })
    },
    onSuccess: () => {
      if (ref) track({ event: 'trading_enabled', venue: ref.venue })
    },
    onError: (failure) => {
      const error = failure instanceof TradeFailure ? failure.error.kind : 'unexpected'
      if (ref) track({ event: 'trading_enable_failed', venue: ref.venue, error })
    },
    onSettled: () => {
      setProgress(null)
      if (ref) void client.invalidateQueries({ queryKey: tradeKeys(ref).all })
    },
  })
  const forget = useMutation<undefined, TradeFailure>({
    networkMode: 'always',
    mutationFn: async () => {
      const account = ref!
      const { revoke, secrets } = TRADING[account.venue]
      if (revoke)
        await guard(account.venue, async () => {
          const provider = toEip1193(await connector!.getProvider())
          await revoke(contextFor(account), walletSigner(provider, account.owner, switchOrAddChain))
        })
      keySlot(account, secrets).clear()
    },
    onSettled: () => {
      if (ref) void client.invalidateQueries({ queryKey: tradeKeys(ref).all })
    },
  })
  if (!module || !sendsOrders(venue)) return { status: 'read-only' }
  if (unavailable) return { status: 'unavailable', reason: unavailable }
  if (!ref) return { status: 'disconnected' }
  if (linked) {
    return {
      status: 'ready',
      ref,
      capabilities: module.capabilities,
      forget: {
        revokes: Boolean(module.revoke),
        run: () => forget.mutate(),
        pending: forget.isPending,
        error: forget.error?.error ?? null,
      },
    }
  }
  return {
    status: 'setup',
    ref,
    capabilities: module.capabilities,
    steps: steps.data,
    keyed: slot?.endsWith(':keyed') ?? false,
    enable: () => enable.mutate(),
    progress,
    error: enable.error?.error ?? null,
    stepsError: steps.error?.error ?? null,
    checking: steps.isFetching,
    retrySteps: () => void steps.refetch(),
  }
}

export function useAccountView(ref: AccountRef | null) {
  const query = useQuery(
    queryOptions<AccountView, TradeFailure>({
      queryKey: ref ? tradeKeys(ref).account : ['trade', 'none', 'account'],
      queryFn: ref ? () => guard(ref.venue, () => TRADING[ref.venue].account(contextFor(ref))) : skipToken,
      refetchInterval: ACCOUNT_POLL_MS,
    }),
  )
  return {
    view: query.data,
    error: query.error?.error ?? null,
    isFetching: query.isFetching,
    retry: () => void query.refetch(),
  }
}

export type MarginReading =
  | { readonly status: 'no-estimate' }
  | { readonly status: 'unknown' }
  | { readonly status: 'known'; readonly state: MarginState }

export function useMarginReading(ref: AccountRef | null, symbol: string): MarginReading {
  const margin = ref ? TRADING[ref.venue].margin : undefined
  const query = useQuery(
    queryOptions<MarginState, TradeFailure>({
      queryKey: ref ? [...tradeKeys(ref).all, 'margin', symbol] : ['trade', 'none', 'margin'],
      queryFn: ref && margin ? () => guard(ref.venue, () => margin(contextFor(ref), symbol)) : skipToken,
      refetchInterval: ACCOUNT_POLL_MS,
    }),
  )
  if (!margin) return { status: 'no-estimate' }
  return query.data ? { status: 'known', state: query.data } : { status: 'unknown' }
}

function forgetSettled(client: QueryClient, mutationKey: readonly unknown[]) {
  const cache = client.getMutationCache()
  for (const entry of cache.findAll({ mutationKey, exact: true }))
    if (entry.state.status !== 'pending') cache.remove(entry)
}

export function useTradeCommands(ref: AccountRef | null, keep: 'ticket' | null = null) {
  const client = useQueryClient()
  const commandKey = ref ? tradeKeys(ref).command : ['trade', 'none', 'command']
  const ownKey = keep ? [...commandKey, keep] : commandKey
  const mutation = useMutation<CommandOutcome, TradeFailure, Command>({
    mutationKey: ownKey,
    ...(keep && { gcTime: Infinity }),
    networkMode: 'always',
    mutationFn: (command) =>
      ref
        ? guard(ref.venue, () => TRADING[ref.venue].execute(contextFor(ref), command))
        : Promise.reject(new Error('no account')),
    onMutate: (command) => {
      if (ref) track(commandSent(ref.venue, command))
      if (keep) forgetSettled(client, ownKey)
    },
    onSuccess: (outcome, command) => {
      if (ref) track(commandResult(ref.venue, command, { ok: outcome }))
    },
    onError: (failure, command) => {
      if (ref) track(commandResult(ref.venue, command, { failed: failure.error.kind }))
      if (!ref || failure.error.kind !== 'needs-setup') return
      const slot = keySlot(ref, TRADING[ref.venue].secrets)
      const key = slot.read()
      if (key?.status === 'linked') slot.write({ ...key, status: 'draft' })
    },
    onSettled: (_data, _error, command) => {
      if (!ref) return
      release(ref, command)
      return client.invalidateQueries({ queryKey: tradeKeys(ref).all })
    },
  })
  const inFlight = useMutationState({
    filters: { mutationKey: commandKey, status: 'pending' },
    select: (pending: Mutation<CommandOutcome, TradeFailure, Command>) => pending.state.variables,
  })
  const kept = useMutationState<MutationState<CommandOutcome, TradeFailure, Command>>({
    filters: { mutationKey: ownKey, exact: true },
  })
  const state = keep ? kept.at(-1) : mutation
  const unknown =
    state?.error?.error.kind === 'unknown-outcome' && state.variables
      ? sentOrders(state.variables, state.submittedAt)
      : null
  const lookup = useQuery(
    // eslint-disable-next-line @tanstack/query/exhaustive-deps -- the client ids and the send time name the write
    queryOptions<OrderLookup, TradeFailure>({
      queryKey: [
        ...(ref ? tradeKeys(ref).all : ['trade', 'none']),
        'lookup',
        unknown?.clientIds.join() ?? null,
        unknown?.trailing?.sentAt ?? null,
      ],
      queryFn:
        ref && unknown
          ? async () => {
              await new Promise((resolve) => setTimeout(resolve, LOOKUP_DELAY_MS))
              const result = await guard(ref.venue, () => TRADING[ref.venue].lookup(contextFor(ref), unknown))
              track({ event: 'order_lookup', venue: ref.venue, found: result.kind === 'found' })
              return result
            }
          : skipToken,
      retry: false,
      staleTime: Infinity,
    }),
  )
  return {
    run: (command: Command): boolean => {
      if (!ref || !claim(ref, command)) return false
      mutation.mutate(command)
      return true
    },
    last: {
      outcome: state?.data ?? null,
      error: state?.error?.error ?? null,
      pending: state?.status === 'pending',
      command: state?.variables ?? null,
      lookup: unknown
        ? {
            result: lookup.data ?? null,
            error: lookup.error?.error ?? null,
            pending: lookup.isPending || lookup.isFetching,
            askAgain: () => void lookup.refetch(),
          }
        : null,
    },
    inFlight,
  }
}
