import { useMemo, useSyncExternalStore } from 'react'
import { queryOptions, skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { WITHDRAWALS } from '@tape/trade'
import { claim, release } from '@tape/trade/in-flight'
import type { AccountRef, TradeFailure } from '@tape/trade/types'
import { toEip1193, walletSigner } from '@tape/trade/wallet'
import type { SentWithdrawal, WithdrawProgress } from '@tape/trade/withdraw'
import { useWalletConnection } from '#/wallet/connection'
import { track } from '#/analytics/track'
import { switchOrAddChain } from '#/wallet/config'
import { guard } from './guard'
import { contextFor, tradeKeys } from './hooks'
import {
  clearWithdrawal,
  finishWithdrawal,
  parseWithdrawal,
  storeWithdrawal,
  subscribeVault,
  withdrawalSnapshot,
} from './vault'
import type { WithdrawalRecord } from './vault'
import { followed } from './withdraw-trail'

const WITHDRAW = { kind: 'withdraw' } as const

export const withdrawVenue = (ref: AccountRef) => WITHDRAWALS[ref.venue] ?? null

/** Signs the withdrawal with the wallet and resolves once the venue takes it. */
export function useWithdraw(ref: AccountRef) {
  const { connector } = useWalletConnection()
  const client = useQueryClient()
  const sent = useStoredWithdrawal(ref)
  const mutation = useMutation<SentWithdrawal, TradeFailure, { amount: bigint; before: bigint }>({
    networkMode: 'always',
    mutationFn: ({ amount, before }) =>
      guard(ref.venue, async () => {
        const venue = withdrawVenue(ref)
        if (!venue || !connector) throw new Error('No wallet connected')
        const provider = toEip1193(await connector.getProvider())
        const taken = await venue.withdraw(contextFor(ref), walletSigner(provider, ref.owner, switchOrAddChain), amount)
        storeWithdrawal(ref, { amount: taken.amount, nonce: taken.nonce, sentAt: Date.now(), before, outcome: null })
        return taken
      }),
    onMutate: () => track({ event: 'withdraw_started', venue: ref.venue }),
    onSuccess: () => track({ event: 'withdraw_sent', venue: ref.venue }),
    onError: (failure) => track({ event: 'withdraw_failed', venue: ref.venue, error: failure.error.kind }),
    onSettled: () => {
      release(ref, WITHDRAW)
      return client.invalidateQueries({ queryKey: tradeKeys(ref).account })
    },
  })
  return {
    send: (amount: bigint, before: bigint) => {
      if (claim(ref, WITHDRAW)) mutation.mutate({ amount, before })
    },
    pending: mutation.isPending && sent === null,
    sent,
    error: mutation.error?.error ?? null,
    reset: mutation.reset,
    forget: () => {
      if (sent) clearWithdrawal(ref, sent.nonce)
      mutation.reset()
    },
  }
}

export function useStoredWithdrawal(ref: AccountRef): WithdrawalRecord | null {
  const raw = useSyncExternalStore(
    subscribeVault,
    () => withdrawalSnapshot(ref),
    () => null,
  )
  return useMemo(() => parseWithdrawal(raw), [raw])
}

/** Looks for the withdrawal on the venue until it finalizes or Tape stops following it. Null before the first answer or with nothing sent. */
export function useWithdrawProgress(
  ref: AccountRef,
  sent: WithdrawalRecord | null,
  now: number,
): WithdrawProgress | null {
  const venue = withdrawVenue(ref)
  const query = useQuery(
    // eslint-disable-next-line @tanstack/query/exhaustive-deps -- the nonce names the withdrawal
    queryOptions<WithdrawProgress, TradeFailure>({
      queryKey: [...tradeKeys(ref).all, 'withdraw', sent?.nonce ?? null],
      queryFn:
        venue && sent && followed(sent, now)
          ? () =>
              guard(ref.venue, async () => {
                const reported = await venue.progress(contextFor(ref), sent)
                if (reported.stage === 'finalized') finishWithdrawal(ref, sent.nonce, reported)
                return reported
              })
          : skipToken,
      refetchInterval: (state) => (state.state.data?.stage === 'finalized' ? false : (venue?.pollEvery ?? false)),
      staleTime: (state) => (state.state.data?.stage === 'finalized' ? Infinity : 0),
    }),
  )
  return sent?.outcome ?? query.data ?? null
}
