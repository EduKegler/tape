import { concat, getAddress, hashDomain, hashStruct, keccak256, numberToHex } from 'viem'
import type { Address, Hex, TypedDataDomain, TypedDataParameter } from 'viem'
import { mnemonicToAccount } from 'viem/accounts'
import type { BrowserContext } from '@playwright/test'

/** Foundry's default mnemonic, so the addresses are the ones Anvil prints. */
const ANVIL_MNEMONIC = 'test test test test test test test test test test test junk'
const signers = {
  alice: mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: 0 }),
  bob: mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: 1 }),
}
type TestAccount = keyof typeof signers
export const ACCOUNTS = { alice: signers.alice.address, bob: signers.bob.address } as const

interface TypedData {
  readonly domain: Readonly<Record<string, unknown>>
  readonly primaryType: string
  readonly message: Readonly<Record<string, unknown>>
}

interface SignRequest extends TypedData {
  readonly domain: TypedDataDomain
  readonly types: Record<string, readonly TypedDataParameter[]>
  readonly message: Record<string, unknown>
}

interface Transaction {
  readonly to: Address
  readonly data: Hex
  readonly value: bigint
  readonly chainId: number | null
}

type Asked =
  | { readonly kind: 'connect'; readonly account: TestAccount }
  | { readonly kind: 'switch-chain'; readonly from: number; readonly to: number }
  | { readonly kind: 'add-chain'; readonly from: number; readonly to: number }
  | {
      readonly kind: 'sign'
      readonly from: TestAccount
      readonly selected: TestAccount
      readonly chainId: number
      readonly typedData: TypedData
    }
  | {
      readonly kind: 'send'
      readonly from: TestAccount
      readonly chainId: number
      readonly tx: Transaction
    }
type AskedOf<TKind extends Asked['kind']> = Extract<Asked, { kind: TKind }>

export interface Wallet {
  asked: () => readonly Asked[]
  askedFor: <TKind extends Asked['kind']>(kind: TKind) => readonly AskedOf<TKind>[]
  switchAccount: (to: TestAccount) => Promise<void>
  switchChain: (chainId: number) => Promise<void>
  unanswered: () => readonly string[]
  /** The next connect request is refused with EIP-1193's 4001, as when the trader says no in the popup. */
  rejectNextConnect: () => void
  /** The next signature request is refused with EIP-1193's 4001, as when the trader says no in the popup. */
  rejectNextSign: () => void
  /** The next chain switch or chain add the wallet would prompt for is refused with EIP-1193's 4001. */
  rejectNextSwitch: () => void
  /** From now on each transaction waits in the wallet, as while its owner reads the prompt, until answerSend or rejectSend answers it. */
  holdSends: () => void
  /** Answers the oldest waiting transaction with this hash, or the next one sent. */
  answerSend: (hash: Hex) => void
  /** Refuses the oldest waiting transaction with EIP-1193's 4001, or the next one sent. */
  rejectSend: () => void
  /** Fails the oldest waiting transaction, or the next one sent, with JSON-RPC's internal error, as a wallet whose node refused it. */
  failSend: (message: string) => void
  holdNextConnect: () => () => void
  /** Holds the nth signature request from now until the returned release is called. */
  holdSign: (nth: number) => () => void
  /** Answers every second signature request with the other valid signature of the pair, as a wallet with a random nonce does. */
  signUnstably: () => void
}

type Emit = readonly ['accountsChanged', readonly Address[]] | readonly ['chainChanged', Hex]
type Reply =
  | { readonly result: unknown; readonly emit: readonly Emit[] }
  | { readonly error: { readonly code: number; readonly message: string } }
interface Request {
  readonly method: string
  readonly params?: readonly unknown[]
}

const BINDING = '__tapeTestWallet'
const EVENT = 'tape-test-wallet'
/** EIP-1193 codes for a refusal, an account the wallet does not hold and a method it does not support. */
const USER_REJECTED = 4001
const UNAUTHORIZED = 4100
const UNSUPPORTED = 4200
/** JSON-RPC 2.0's internal error, which MetaMask answers when the node it sends through refuses a transaction. */
const INTERNAL_ERROR = -32603
/** MetaMask's code for a switch to a chain the wallet has not added. */
const UNRECOGNIZED_CHAIN = 4902
/** The order of secp256k1 (SEC 2). (r, n - s) with the recovery bit flipped signs the same hash as (r, s). */
const SECP256K1_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n

const otherSignature = (signature: Hex): Hex => {
  const sValue = BigInt(`0x${signature.slice(66, 130)}`)
  const recovery = Number.parseInt(signature.slice(130), 16)
  return `${signature.slice(0, 66)}${(SECP256K1_N - sValue).toString(16).padStart(64, '0')}${(recovery === 27 ? 28 : 27).toString(16)}` as Hex
}

/** viem's hashTypedData without its name check, which refuses Hyperliquid's `HyperliquidTransaction:` types. */
const typedDataHash = ({ domain, types, primaryType, message }: SignRequest) =>
  keccak256(concat(['0x1901', hashDomain({ domain, types }), hashStruct({ data: message, primaryType, types })]))

/** EIP-6963 asks for the icon as a data URI. */
const ICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><rect width="28" height="28" fill="#7084ff"/></svg>')}`

const accountOf = (address: unknown) =>
  (Object.keys(signers) as TestAccount[]).find(
    (name) => typeof address === 'string' && signers[name].address.toLowerCase() === address.toLowerCase(),
  )

/**
 * Starts on Ethereum and knows only the chains a fresh MetaMask ships with, so Arbitrum Sepolia has to be added.
 * It sits on `window.ethereum` and announces itself through EIP-6963 once under each of `names`.
 */
export async function installWallet(context: BrowserContext, names: readonly string[]): Promise<Wallet> {
  const state = {
    selected: 'alice' as TestAccount,
    chainId: 1,
    chains: new Set([1, 11_155_111]),
    connected: false,
    asked: [] as Asked[],
    unanswered: [] as string[],
    reject: false,
    hold: null as Promise<void> | null,
    signs: 0,
    signHold: null as { readonly at: number; readonly until: Promise<void> } | null,
    unstable: false,
    rejectSign: false,
    rejectSwitch: false,
    holdingSends: false,
    waitingSends: [] as ((reply: Reply) => void)[],
    sendReplies: [] as Reply[],
  }
  const accounts = () => (state.connected ? [ACCOUNTS[state.selected]] : [])
  const emit = async (events: readonly Emit[]) => {
    for (const page of context.pages())
      await page.evaluate(([event, list]) => window.dispatchEvent(new CustomEvent(event, { detail: list })), [
        EVENT,
        events,
      ] as const)
  }

  const answer = async ({ method, params = [] }: Request): Promise<Reply> => {
    switch (method) {
      case 'eth_accounts':
        return { result: accounts(), emit: [] }
      case 'eth_chainId':
        return { result: numberToHex(state.chainId), emit: [] }
      case 'eth_requestAccounts':
      case 'wallet_requestPermissions': {
        if (state.hold) {
          const hold = state.hold
          state.hold = null
          await hold
        }
        if (state.reject) {
          state.reject = false
          return { error: { code: USER_REJECTED, message: 'User rejected the request.' } }
        }
        state.connected = true
        state.asked.push({ kind: 'connect', account: state.selected })
        const result =
          method === 'eth_requestAccounts'
            ? accounts()
            : [{ parentCapability: 'eth_accounts', caveats: [{ type: 'restrictReturnedAccounts', value: accounts() }] }]
        return { result, emit: [] }
      }
      case 'wallet_getPermissions':
        return { result: state.connected ? [{ parentCapability: 'eth_accounts' }] : [], emit: [] }
      case 'wallet_revokePermissions':
        state.connected = false
        return { result: null, emit: [['accountsChanged', []]] }
      case 'wallet_switchEthereumChain': {
        const to = Number((params[0] as { chainId: Hex }).chainId)
        if (!state.chains.has(to))
          return {
            error: {
              code: UNRECOGNIZED_CHAIN,
              message: `Unrecognized chain ID "${numberToHex(to)}". Try adding the chain using wallet_addEthereumChain first.`,
            },
          }
        if (state.rejectSwitch) {
          state.rejectSwitch = false
          return { error: { code: USER_REJECTED, message: 'User rejected the request.' } }
        }
        state.asked.push({ kind: 'switch-chain', from: state.chainId, to })
        if (to === state.chainId) return { result: null, emit: [] }
        state.chainId = to
        return { result: null, emit: [['chainChanged', numberToHex(to)]] }
      }
      // MetaMask switches to a chain it adds in the same prompt.
      case 'wallet_addEthereumChain': {
        const to = Number((params[0] as { chainId: Hex }).chainId)
        if (state.rejectSwitch) {
          state.rejectSwitch = false
          return { error: { code: USER_REJECTED, message: 'User rejected the request.' } }
        }
        state.asked.push({ kind: 'add-chain', from: state.chainId, to })
        state.chains.add(to)
        if (to === state.chainId) return { result: null, emit: [] }
        state.chainId = to
        return { result: null, emit: [['chainChanged', numberToHex(to)]] }
      }
      case 'eth_signTypedData_v4': {
        const [address, json] = params as [string, string]
        const from = accountOf(address)
        if (!from) return { error: { code: UNAUTHORIZED, message: `The test wallet does not hold ${address}` } }
        const request = JSON.parse(json) as SignRequest
        const { domain, primaryType, message } = request
        state.signs += 1
        const signNumber = state.signs
        if (state.signHold?.at === signNumber) await state.signHold.until
        if (state.rejectSign) {
          state.rejectSign = false
          return { error: { code: USER_REJECTED, message: 'User rejected the request.' } }
        }
        state.asked.push({
          kind: 'sign',
          from,
          selected: state.selected,
          chainId: state.chainId,
          typedData: { domain, primaryType, message },
        })
        const signature = await signers[from].sign({ hash: typedDataHash(request) })
        return { result: state.unstable && signNumber % 2 === 0 ? otherSignature(signature) : signature, emit: [] }
      }
      case 'eth_sendTransaction': {
        const tx = params[0] as { from: string; to: Address; data: Hex; value?: Hex; chainId?: Hex }
        const from = accountOf(tx.from)
        if (!from) return { error: { code: UNAUTHORIZED, message: `The test wallet does not hold ${tx.from}` } }
        state.asked.push({
          kind: 'send',
          from,
          chainId: state.chainId,
          tx: {
            to: getAddress(tx.to),
            data: tx.data,
            value: BigInt(tx.value ?? '0x0'),
            chainId: tx.chainId ? Number(tx.chainId) : null,
          },
        })
        if (!state.holdingSends) return { error: { code: USER_REJECTED, message: 'The test wallet only reads' } }
        const early = state.sendReplies.shift()
        if (early) return early
        return new Promise<Reply>((resolve) => state.waitingSends.push(resolve))
      }
      default:
        state.unanswered.push(method)
        return { error: { code: UNSUPPORTED, message: `The test wallet does not answer ${method}` } }
    }
  }

  const replySend = (reply: Reply) => {
    const waiting = state.waitingSends.shift()
    if (waiting) waiting(reply)
    else state.sendReplies.push(reply)
  }

  await context.exposeBinding(BINDING, (_source, request: Request) => answer(request))
  await context.addInitScript(provider, { binding: BINDING, event: EVENT, names, icon: ICON })

  return {
    asked: () => [...state.asked],
    askedFor: (kind) => state.asked.filter((entry): entry is AskedOf<typeof kind> => entry.kind === kind),
    switchAccount: async (to) => {
      if (to === state.selected) return
      state.selected = to
      if (state.connected) await emit([['accountsChanged', accounts()]])
    },
    switchChain: async (chainId) => {
      state.chains.add(chainId)
      if (chainId === state.chainId) return
      state.chainId = chainId
      await emit([['chainChanged', numberToHex(chainId)]])
    },
    unanswered: () => [...state.unanswered],
    rejectNextConnect: () => {
      state.reject = true
    },
    rejectNextSign: () => {
      state.rejectSign = true
    },
    rejectNextSwitch: () => {
      state.rejectSwitch = true
    },
    holdSends: () => {
      state.holdingSends = true
    },
    answerSend: (hash) => replySend({ result: hash, emit: [] }),
    rejectSend: () => replySend({ error: { code: USER_REJECTED, message: 'User rejected the request.' } }),
    failSend: (message) => replySend({ error: { code: INTERNAL_ERROR, message } }),
    holdNextConnect: () => {
      let release = () => {}
      state.hold = new Promise((resolve) => {
        release = resolve
      })
      return () => release()
    },
    holdSign: (nth) => {
      let release = () => {}
      state.signHold = {
        at: state.signs + nth,
        until: new Promise((resolve) => {
          release = resolve
        }),
      }
      return () => release()
    },
    signUnstably: () => {
      state.unstable = true
    },
  }
}

/** Playwright's addInitScript sends this function as source, so it closes over nothing. */
function provider({
  binding,
  event,
  names,
  icon,
}: {
  binding: string
  event: string
  names: readonly string[]
  icon: string
}) {
  type Listener = (value: unknown) => void
  const listeners = new Map<string, Set<Listener>>()
  const dispatch = (events: readonly (readonly [string, unknown])[]) => {
    for (const [name, value] of events) for (const listener of listeners.get(name) ?? []) listener(value)
  }
  window.addEventListener(event, (emitted) => dispatch((emitted as CustomEvent<readonly [string, unknown][]>).detail))
  const ethereum = {
    async request(request: { method: string; params?: unknown[] }) {
      const reply = await (window as unknown as Record<string, (request: unknown) => Promise<Reply>>)[binding]!(request)
      // oxlint-disable-next-line typescript/only-throw-error -- MetaMask rejects with a plain { code, message }, not an Error
      if ('error' in reply) throw { ...reply.error }
      dispatch(reply.emit)
      return reply.result
    },
    on(name: string, listener: Listener) {
      listeners.set(name, (listeners.get(name) ?? new Set()).add(listener))
      return ethereum
    },
    removeListener(name: string, listener: Listener) {
      listeners.get(name)?.delete(listener)
      return ethereum
    },
  }
  Object.assign(window, { ethereum })
  const announce = () => {
    names.forEach((name, index) =>
      window.dispatchEvent(
        new CustomEvent('eip6963:announceProvider', {
          detail: Object.freeze({
            info: {
              uuid: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
              name,
              icon,
              rdns: `dev.tape.test${index}`,
            },
            provider: ethereum,
          }),
        }),
      ),
    )
  }
  window.addEventListener('eip6963:requestProvider', announce)
  announce()
}
