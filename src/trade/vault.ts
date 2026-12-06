import { z } from 'zod'
import { isHex } from 'viem'
import type { Hex } from 'viem'
import type { DepositFee, DepositTerms } from '@tape/trade/deposit'
import { accountKey } from '@tape/trade/types'
import type { AccountRef, KeySlot, SecretLifetime, StoredKey } from '@tape/trade/types'
import type { WithdrawProgress } from '@tape/trade/withdraw'

const stored = z.object({ status: z.enum(['draft', 'linked']), public: z.record(z.string(), z.string()) })
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

const slotName = (ref: AccountRef) => `tape:trade:v1:${accountKey(ref)}`

export function keySlot(ref: AccountRef, lifetime: SecretLifetime): KeySlot {
  const name = slotName(ref)
  const secretStore = () => (lifetime === 'tab' ? sessionStorage : localStorage)
  return {
    read() {
      const raw = localStorage.getItem(name)
      const parsed = raw ? stored.safeParse(JSON.parse(raw)) : null
      if (!parsed?.success) return null
      return { ...parsed.data, secret: secretStore().getItem(`${name}:secret`) }
    },
    write(key: StoredKey) {
      localStorage.setItem(name, JSON.stringify({ status: key.status, public: key.public }))
      if (key.secret === null) secretStore().removeItem(`${name}:secret`)
      else secretStore().setItem(`${name}:secret`, key.secret)
      notify()
    },
    clear() {
      localStorage.removeItem(name)
      secretStore().removeItem(`${name}:secret`)
      notify()
    },
  }
}

const INTERNAL_TRAFFIC = 'tape:analytics:internal'

export const isInternalTraffic = () => localStorage.getItem(INTERNAL_TRAFFIC) === '1'

export function markInternalTraffic(internal: boolean) {
  if (internal) localStorage.setItem(INTERNAL_TRAFFIC, '1')
  else localStorage.removeItem(INTERNAL_TRAFFIC)
}

export function subscribeVault(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => event.key?.startsWith('tape:trade:') && listener()
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

type DepositOutcome =
  | { readonly stage: 'credited'; readonly amount: bigint; readonly at: number; readonly receipt: string }
  | { readonly stage: 'reverted' }
  | { readonly stage: 'replaced' }

/** A deposit as Tape sent it, and what came of it. Kept so a reload or a later visit still has the receipt. */
export interface DepositRecord {
  readonly chainId: number
  readonly amount: bigint
  readonly fee: DepositFee
  readonly message: DepositTerms['message']
  readonly hash: Hex
  /** The hash the wallet sped the transaction up to, which the chain and the venue know it by. */
  readonly replacement: Hex | null
  readonly sentAt: number
  /** Wei, once the source chain has the receipt. */
  readonly gasPaid: bigint | null
  /** When this device saw the source chain's receipt. Null on a record stored before Tape kept it. */
  readonly confirmedAt: number | null
  readonly outcome: DepositOutcome | null
  /** The trader opened the receipt after the deposit ended. Until then it stays beside Deposit in Account. */
  readonly seen: boolean
}

const MAX_DEPOSITS = 20
const units = z
  .string()
  .regex(/^\d+$/)
  .transform((digits) => BigInt(digits))
const txHash = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .refine(isHex)
const depositRecord = z.object({
  chainId: z.number().int(),
  amount: units,
  fee: z.object({ expected: units, max: units }),
  message: z.object({ via: z.string(), wei: units }).nullable().default(null),
  hash: txHash,
  replacement: txHash.nullable().default(null),
  sentAt: z.number(),
  gasPaid: units.nullable(),
  confirmedAt: z.number().nullable().default(null),
  seen: z.boolean().default(true),
  outcome: z
    .discriminatedUnion('stage', [
      z.object({ stage: z.literal('credited'), amount: units, at: z.number(), receipt: z.string() }),
      z.object({ stage: z.literal('reverted') }),
      z.object({ stage: z.literal('replaced') }),
    ])
    .nullable(),
})

const depositsName = (ref: AccountRef) => `tape:trade:v1:${accountKey(ref)}:deposits`

/** The raw stored list, stable between writes, for useSyncExternalStore. */
export const depositsSnapshot = (ref: AccountRef) => localStorage.getItem(depositsName(ref))

export function parseDeposits(raw: string | null): readonly DepositRecord[] {
  if (!raw) return []
  const parsed = z.array(z.unknown()).safeParse(JSON.parse(raw))
  return parsed.success ? parsed.data.flatMap((entry) => depositRecord.safeParse(entry).data ?? []) : []
}

const bigintsAsText = (_key: string, value: unknown) => (typeof value === 'bigint' ? value.toString() : value)

function writeDeposits(ref: AccountRef, records: readonly DepositRecord[]) {
  localStorage.setItem(depositsName(ref), JSON.stringify(records.slice(0, MAX_DEPOSITS), bigintsAsText))
  notify()
}

export function addDeposit(ref: AccountRef, record: DepositRecord) {
  writeDeposits(ref, [
    record,
    ...parseDeposits(depositsSnapshot(ref)).filter((deposit) => deposit.hash !== record.hash),
  ])
}

export function updateDeposit(
  ref: AccountRef,
  hash: Hex,
  patch: Partial<Pick<DepositRecord, 'replacement' | 'gasPaid' | 'confirmedAt' | 'outcome' | 'seen'>>,
) {
  writeDeposits(
    ref,
    parseDeposits(depositsSnapshot(ref)).map((deposit) => (deposit.hash === hash ? { ...deposit, ...patch } : deposit)),
  )
}

/** A withdrawal the venue took, kept so a reload or another venue still finds its slip. */
export interface WithdrawalRecord {
  readonly amount: bigint
  /** What the wallet signed, which names the withdrawal on the venue. */
  readonly nonce: number
  readonly sentAt: number
  /** USDC base units free to withdraw when it was sent, for the slip's before and after. */
  readonly before: bigint
  /** What the venue sent, kept so the receipt outlives the follow. */
  readonly outcome: WithdrawalOutcome | null
}

export type WithdrawalOutcome = Extract<WithdrawProgress, { stage: 'finalized' }>

const withdrawalRecord = z.object({
  amount: units,
  nonce: z.number().int(),
  sentAt: z.number(),
  before: units,
  outcome: z
    .object({ stage: z.literal('finalized'), received: units, at: z.number() })
    .nullable()
    .default(null),
})
const withdrawalName = (ref: AccountRef) => `tape:trade:v1:${accountKey(ref)}:withdrawal`

export const withdrawalSnapshot = (ref: AccountRef) => localStorage.getItem(withdrawalName(ref))

export function parseWithdrawal(raw: string | null): WithdrawalRecord | null {
  if (!raw) return null
  return withdrawalRecord.safeParse(JSON.parse(raw)).data ?? null
}

export function storeWithdrawal(ref: AccountRef, record: WithdrawalRecord) {
  localStorage.setItem(withdrawalName(ref), JSON.stringify(record, bigintsAsText))
  notify()
}

/** Only onto the withdrawal with this nonce, so a newer one sent from another tab stays as it is. */
export function finishWithdrawal(ref: AccountRef, nonce: number, outcome: WithdrawalOutcome) {
  const record = parseWithdrawal(withdrawalSnapshot(ref))
  if (record?.nonce === nonce) storeWithdrawal(ref, { ...record, outcome })
}

/** Only the withdrawal with this nonce, so a newer one sent from another tab stays. */
export function clearWithdrawal(ref: AccountRef, nonce: number) {
  if (parseWithdrawal(withdrawalSnapshot(ref))?.nonce !== nonce) return
  localStorage.removeItem(withdrawalName(ref))
  notify()
}
