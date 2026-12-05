import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { bytesToHex, hexToBytes, parseSignature } from 'viem'
import type { Address, Hex } from 'viem'
import { describe, expect, it } from 'vitest'
import { decimalsOf, parsePx, parseQty, plainDecimal } from '@tape/core/fixed'
import type { Qty } from '@tape/core/fixed'
import { marketKey } from '@tape/core/ids'
import type { Base } from '@tape/core/ids'
import type { MarketSpec } from '@tape/core/market'
import { buildIntent, newClientId } from './intent'
import type { IntentDraft } from './intent'
import { dydx } from './dydx'
import { deriveKey, onboarding, sdk, validatorOf, walletOf } from './dydx/client'
import { clientIdOf, quantums, subticks } from './dydx/wire'
import { hyperliquid, userAction } from './hyperliquid'
import { signL1Action } from './hyperliquid/sign'
import { cancelAction, modifyAction, orderAction, orderWire } from './hyperliquid/wire'
import { orderly } from './orderly'
import { accountId, orderlyKey, signRequest } from './orderly/sign'
import { orderBody } from './orderly/wire'
import { protectIntent } from './protect'
import { localSigner } from './typed-data'
import type { TypedData } from './typed-data'
import { TradeFailure, sentOrders } from './types'
import type {
  AccountSnapshot,
  AccountView,
  Bps,
  Command,
  KeySlot,
  OrderIntent,
  OrderRef,
  StoredKey,
  TradingVenue,
  VenueContext,
  WalletSigner,
} from './types'

const sentOf = (intent: OrderIntent) => sentOrders({ kind: 'place', intent })!

interface Exchange {
  readonly method: string
  readonly url: string
  readonly request: unknown
  readonly status: number
  readonly response: unknown
}

function recorder(keep: (url: string, body: unknown) => boolean) {
  let exchanges: Exchange[] = []
  const fetch = (async (url: string, init?: RequestInit) => {
    const response = await globalThis.fetch(url, init)
    const text = await response.text()
    const sent = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null
    if (keep(url, sent)) {
      const { signature: _signature, ...request } = sent ?? {}
      exchanges.push({
        method: init?.method ?? 'GET',
        url,
        request: sent ? request : null,
        status: response.status,
        response: JSON.parse(text),
      })
    }
    return new Response(text, { status: response.status })
  }) as typeof globalThis.fetch
  const take = () => {
    const taken = exchanges
    exchanges = []
    return taken
  }
  return { fetch, take }
}

const ignoreVerdict = (promise: Promise<unknown>) =>
  promise.then(
    () => {},
    (error: unknown) => {
      if (!(error instanceof TradeFailure)) throw error
    },
  )

const leftNothing = { orders: [], positions: [] }

const draft: IntentDraft = {
  side: 'buy',
  kind: 'limit',
  price: '',
  size: '',
  tif: 'gtc',
  reduceOnly: false,
  takeProfits: [],
  stopLoss: '',
  slippage: 500 as Bps,
  bid: '',
  ask: '',
  start: '',
  end: '',
  count: '',
  skew: '1',
  retracement: '',
  retracementUnit: 'pct',
  activation: '',
}

function intentOf(venue: TradingVenue, spec: MarketSpec, changes: Partial<IntentDraft>): OrderIntent {
  const built = buildIntent(spec, { ...draft, ...changes }, venue.capabilities)
  if (!built.ok) throw new Error(`draft refused: ${JSON.stringify(built.errors)}`)
  return built.intent
}

/** The dYdX and Orderly testnet faucets rate-limit by IP, so a rerun trades on the account they already paid. */
const ACCOUNTS = process.env.RECORD_WRITES_ACCOUNTS ?? join(tmpdir(), 'tape-writes')

function throwaway(name: string, make: () => string): string {
  const file = join(ACCOUNTS, `${name}.key`)
  if (existsSync(file)) return readFileSync(file, 'utf8').trim()
  mkdirSync(ACCOUNTS, { recursive: true })
  const secret = make()
  writeFileSync(file, secret, { mode: 0o600 })
  return secret
}

/** The close of the `cases` object that ends every recording `write` makes. */
const CASES_END = '\n  }\n}\n'

/**
 * With RECORD_WRITES_ADD set, adds only the cases the committed recording lacks, under a `funded` note of when and
 * by whom, and leaves every byte of the committed file before them as it is.
 */
function write(venue: string, recording: { cases: Record<string, unknown> } & Record<string, unknown>) {
  const file = new URL(`./__fixtures__/writes.${venue}.json`, import.meta.url)
  if (!process.env.RECORD_WRITES_ADD) {
    writeFileSync(file, `${JSON.stringify(recording, null, 2)}\n`)
    return
  }
  const text = readFileSync(file, 'utf8')
  const committed = JSON.parse(text) as { cases: Record<string, unknown>; funded?: unknown }
  if (committed.funded !== undefined || !text.endsWith(CASES_END))
    throw new Error(`writes.${venue}.json already has added cases; restore it before adding again`)
  const added = Object.entries(recording.cases).filter(([name]) => !(name in committed.cases))
  if (added.length === 0) return
  const { cases: _cases, ...about } = recording
  const indented = (value: unknown, by: string) => JSON.stringify(value, null, 2).replaceAll('\n', `\n${by}`)
  const entries = added.map(([name, value]) => `    ${JSON.stringify(name)}: ${indented(value, '    ')}`)
  writeFileSync(
    file,
    `${text.slice(0, -CASES_END.length)},\n${entries.join(',\n')}\n  },\n  "funded": ${indented({ ...about, cases: added.map(([name]) => name) }, '  ')}\n}\n`,
  )
}

/** A faucet's answer, printed so a run that stays unfunded says why. */
async function faucetAnswer(name: string, answer: Response): Promise<string> {
  const text = await answer.text()
  process.stdout.write(`${name} faucet ${answer.status} ${text}\n`)
  return text
}

const HL = 'https://api.hyperliquid-testnet.xyz'
/** USDC in Hyperliquid testnet's spotMeta, as name:tokenId. */
const USDC_TESTNET = 'USDC:0xeb62eee3685fc4c43992febcd9e75443'

async function hlInfo<T>(body: unknown): Promise<T> {
  const response = await fetch(`${HL}/info`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return (await response.json()) as T
}

/** The 5 significant figures Hyperliquid allows, cut down, at most at the market's price decimals. */
function sigfig(value: number, decimals: number): string {
  const digits = Math.max(0, Math.min(decimals, 5 - Math.floor(Math.log10(value)) - 1))
  const unit = 10 ** digits
  return (Math.floor(value * unit) / unit).toFixed(digits)
}

async function recordHyperliquid(keyFile: string) {
  const secret = readFileSync(keyFile, 'utf8').trim() as Hex
  const owner = privateKeyToAccount(secret).address.toLowerCase() as Address
  const coin = process.env.RECORD_WRITES_HL_COIN ?? 'BTC'
  type Meta = { universe: { name: string; szDecimals: number }[] }
  type State = {
    marginSummary: { accountValue: string }
    assetPositions: { position: { coin: string; szi: string } }[]
  }
  const state = () =>
    Promise.all([
      hlInfo<State>({ type: 'clearinghouseState', user: owner }),
      hlInfo<{ coin: string; oid: number }[]>({ type: 'frontendOpenOrders', user: owner }),
    ]).then(([clearinghouse, orders]) => ({
      equity: clearinghouse.marginSummary.accountValue,
      positions: clearinghouse.assetPositions.map(
        (assetPosition) => `${assetPosition.position.coin} ${assetPosition.position.szi}`,
      ),
      orders: orders.map((order) => `${order.coin} ${order.oid}`),
    }))
  const before = await state()
  process.stdout.write(`hyperliquid account before ${JSON.stringify(before)}\n`)
  if (before.positions.some((position) => position.startsWith(`${coin} `)))
    throw new Error(`${coin} already has a position; pick another coin with RECORD_WRITES_HL_COIN`)
  if (before.orders.some((order) => order.startsWith(`${coin} `)))
    throw new Error(`${coin} already has open orders; pick another coin with RECORD_WRITES_HL_COIN`)

  const meta = await hlInfo<Meta>({ type: 'meta' })
  const index = meta.universe.findIndex((asset) => asset.name === coin)
  const qty = meta.universe[index]!.szDecimals
  const spec = {
    key: marketKey('hyperliquid', coin as Base),
    venue: 'hyperliquid',
    base: coin as Base,
    quote: 'USDC',
    kind: 'perp',
    venueSymbol: coin,
    scale: { px: 6 - qty, qty },
    tick: { kind: 'sigfig', figures: 5 },
    step: 1 as Qty,
  } as MarketSpec
  const book = await hlInfo<{ levels: [{ px: string }[], { px: string }[]] }>({ type: 'l2Book', coin })
  const bid = Number(book.levels[0][0]!.px)
  const ask = Number(book.levels[1][0]!.px)
  const far = sigfig(bid * 0.6, spec.scale.px)
  // Hyperliquid's minimum order value is $10, so the size is worth about $12 at the far price.
  const size = (Math.ceil((12 / Number(far)) * 10 ** qty) / 10 ** qty).toFixed(qty)
  const touch = { bid: String(bid), ask: String(ask) }

  const { fetch, take } = recorder(
    (url, body) =>
      url.endsWith('/exchange')
      || ['orderStatus', 'frontendOpenOrders'].includes(String((body as { type?: string } | null)?.type)),
  )
  const ctx = (key: Hex, user: Address): VenueContext => ({
    ref: { venue: 'hyperliquid', network: 'testnet', owner: user },
    config: {
      mainnet: new Set(),
      hyperliquid: { builder: null },
      dydx: { builder: null },
      orderly: { brokerId: { mainnet: null, testnet: 'demo' } },
    },
    keys: {
      read: () => ({ status: 'linked', public: { agent: user }, secret: key }),
      write: () => {},
      clear: () => {},
    },
    fetch,
  })
  const funded = ctx(secret, owner)
  const cases: Record<string, { exchanges: Exchange[] }> = {}
  const run = async (name: string, work: Promise<unknown>) => {
    await ignoreVerdict(work)
    cases[name] = { exchanges: take() }
  }
  const place = (intent: OrderIntent): Command => ({ kind: 'place', intent })
  const cancel = (oid: string): Command => ({ kind: 'cancel', order: `${index}:${oid}` as OrderRef })
  const oidOf = (name: string) => {
    const reply = cases[name]?.exchanges[0]?.response as { response?: { data?: { statuses?: unknown[] } } } | undefined
    const status = reply?.response?.data?.statuses?.[0] as
      { resting?: { oid: number }; filled?: { oid: number } } | undefined
    const oid = status?.resting?.oid ?? status?.filled?.oid
    if (oid === undefined) throw new Error(`${name} has no oid`)
    return String(oid)
  }

  const rest = intentOf(hyperliquid, spec, { price: far, size, ...touch })
  await run('rest', hyperliquid.execute(funded, place(rest)))
  await run('lookupResting', hyperliquid.lookup(funded, sentOf(rest)))
  await run('cancel', hyperliquid.execute(funded, cancel(oidOf('rest'))))
  await run('cancelCanceled', hyperliquid.execute(funded, cancel(oidOf('rest'))))
  await run('lookupCanceled', hyperliquid.lookup(funded, sentOf(rest)))
  await run(
    'lookupUnknown',
    hyperliquid.lookup(funded, sentOf(intentOf(hyperliquid, spec, { price: far, size, ...touch }))),
  )

  const buy = intentOf(hyperliquid, spec, { kind: 'market', size, ...touch })
  await run('fill', hyperliquid.execute(funded, place(buy)))
  await run('lookupFilled', hyperliquid.lookup(funded, sentOf(buy)))
  await run('cancelFilled', hyperliquid.execute(funded, cancel(oidOf('fill'))))
  // Position TP/SL on the open long, then moved, then canceled. The probes send raw actions, so the
  // frames show what Hyperliquid answers before the module reads it.
  const exchangeRaw = async (action: unknown) => {
    const nonce = Date.now()
    const signature = await signL1Action(localSigner(privateKeyToAccount(secret)), action, nonce, 'Testnet')
    const response = await fetch(`${HL}/exchange`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, nonce, signature }),
    })
    return (await response.json()) as { response?: { data?: { statuses?: unknown[] } } }
  }
  const openOrders = () =>
    fetch(`${HL}/info`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'frontendOpenOrders', user: owner }),
    }).then((response) => response.json() as Promise<{ coin: string; oid: number; isPositionTpsl?: boolean }[]>)
  const takeProfitPx = sigfig(ask * 1.5, spec.scale.px)
  const stopLossPx = sigfig(bid * 0.6, spec.scale.px)
  const exitWire = (tpsl: 'tp' | 'sl', triggerPx: string, sz: string, cloid?: Hex) =>
    orderWire(
      index,
      false,
      sigfig(Number(triggerPx) * 0.9, spec.scale.px),
      sz,
      true,
      { trigger: { isMarket: true, triggerPx, tpsl } },
      cloid,
    )
  await run(
    'positionTpslZero',
    exchangeRaw(
      orderAction([exitWire('tp', takeProfitPx, '0'), exitWire('sl', stopLossPx, '0')], 'positionTpsl', null),
    ),
  )
  await run('openAfterZero', openOrders())
  await run(
    'positionTpslSecond',
    exchangeRaw(orderAction([exitWire('tp', sigfig(ask * 1.4, spec.scale.px), '0')], 'positionTpsl', null)),
  )
  await run('openAfterSecond', openOrders())
  const wholeTakeProfit = (await openOrders()).find(
    (order) =>
      order.coin === coin
      && order.isPositionTpsl
      && /take profit/i.test((order as { orderType?: string }).orderType ?? ''),
  )
  take()
  if (wholeTakeProfit)
    await run(
      'modifyWhole',
      exchangeRaw(
        modifyAction([{ oid: wholeTakeProfit.oid, order: exitWire('tp', sigfig(ask * 1.45, spec.scale.px), '0') }]),
      ),
    )
  await run('openAfterModifyWhole', openOrders())
  await run(
    'positionTpsl',
    exchangeRaw(
      orderAction(
        [exitWire('tp', takeProfitPx, size, newClientId()), exitWire('sl', stopLossPx, size, newClientId())],
        'positionTpsl',
        null,
      ),
    ),
  )
  await run('openWithTpsl', openOrders())
  const movedTakeProfit = sigfig(ask * 1.6, spec.scale.px)
  await run(
    'positionTpslAgain',
    exchangeRaw(orderAction([exitWire('tp', movedTakeProfit, size)], 'positionTpsl', null)),
  )
  await run('openAfterAgain', openOrders())
  const takeProfitOid = async () => {
    const orders = (await openOrders()) as { coin: string; oid: number; isPositionTpsl?: boolean; orderType?: string }[]
    take()
    return orders.find(
      (order) => order.coin === coin && order.isPositionTpsl && /take profit/i.test(order.orderType ?? ''),
    )?.oid
  }
  const tpOid = await takeProfitOid()
  if (tpOid !== undefined) {
    const raised = sigfig(ask * 1.7, spec.scale.px)
    await run('modifyTrigger', exchangeRaw(modifyAction([{ oid: tpOid, order: exitWire('tp', raised, size) }])))
    await run('openAfterModifyTrigger', openOrders())
    const stillOid = (await takeProfitOid()) ?? tpOid
    await run(
      'modifyTriggerPlace',
      exchangeRaw(
        modifyAction([{ oid: stillOid, order: exitWire('tp', sigfig(ask * 1.8, spec.scale.px), size) }], true),
      ),
    )
    await run('openAfterModifyTriggerPlace', openOrders())
  }
  await run(
    'modifyFilled',
    exchangeRaw(
      modifyAction([
        { oid: Number(oidOf('fill')), order: orderWire(index, true, far, size, false, { limit: { tif: 'Gtc' } }) },
      ]),
    ),
  )
  const legs = (await openOrders()).filter((order) => order.coin === coin && order.isPositionTpsl)
  take()
  await run('cancelTpsl', exchangeRaw(cancelAction(legs.map((leg) => ({ asset: index, oid: leg.oid })))))
  const close = intentOf(hyperliquid, spec, { kind: 'market', side: 'sell', size, reduceOnly: true, ...touch })
  await run('close', hyperliquid.execute(funded, place(close)))
  await run('openAfterClose', openOrders())

  // A resting order moved in price and size, found again by its new cloid, then moved after its cancel.
  const parked = intentOf(hyperliquid, spec, { price: far, size, ...touch })
  await run('restForModify', hyperliquid.execute(funded, place(parked)))
  const movedCloid = newClientId()
  const lower = sigfig(Number(far) * 0.98, spec.scale.px)
  const bigger = (Number(size) * 2).toFixed(qty)
  await run(
    'modifyResting',
    exchangeRaw(
      modifyAction([
        {
          oid: Number(oidOf('restForModify')),
          order: orderWire(index, true, lower, bigger, false, { limit: { tif: 'Gtc' } }, movedCloid),
        },
      ]),
    ),
  )
  await run('openAfterModify', openOrders())
  await run('lookupModifiedNew', hyperliquid.lookup(funded, { venueSymbol: coin, clientIds: [movedCloid] }))
  await run('lookupModifiedOld', hyperliquid.lookup(funded, { venueSymbol: coin, clientIds: [parked.clientId] }))
  await run(
    'modifyByCloid',
    exchangeRaw(
      modifyAction([
        { oid: movedCloid, order: orderWire(index, true, far, size, false, { limit: { tif: 'Gtc' } }, movedCloid) },
      ]),
    ),
  )
  const parkedNow = (await openOrders()).filter((order) => order.coin === coin)
  take()
  await run('cancelModified', exchangeRaw(cancelAction(parkedNow.map((order) => ({ asset: index, oid: order.oid })))))
  await run(
    'modifyCanceled',
    exchangeRaw(
      modifyAction([
        { oid: movedCloid, order: orderWire(index, true, far, size, false, { limit: { tif: 'Gtc' } }, movedCloid) },
      ]),
    ),
  )

  await run(
    'minimumValue',
    hyperliquid.execute(funded, place(intentOf(hyperliquid, spec, { price: far, size: (1 / 10 ** qty).toFixed(qty) }))),
  )
  await run(
    'reduceOnly',
    hyperliquid.execute(
      funded,
      place(
        intentOf(hyperliquid, spec, { side: 'sell', price: sigfig(ask * 1.4, spec.scale.px), size, reduceOnly: true }),
      ),
    ),
  )
  await run(
    'insufficientMargin',
    hyperliquid.execute(
      funded,
      place(intentOf(hyperliquid, spec, { price: far, size: (1_000_000 / Number(far)).toFixed(qty) })),
    ),
  )
  const stranger = generatePrivateKey()
  await run(
    'unknownSigner',
    hyperliquid.execute(
      ctx(stranger, privateKeyToAccount(stranger).address.toLowerCase() as Address),
      place(intentOf(hyperliquid, spec, { price: far, size, ...touch })),
    ),
  )

  const unfunded = privateKeyToAccount(generatePrivateKey())
  await run(
    'approveUnfunded',
    hyperliquid.enable(
      { ...ctx(stranger, unfunded.address.toLowerCase() as Address), keys: memoryKeys() },
      walletFor(unfunded, 421_614),
      () => {},
    ),
  )

  const pastTapeChecks = async (name: string, px: string, sz: string) => {
    const nonce = Date.now()
    const action = orderAction(
      [orderWire(index, true, px, sz, false, { limit: { tif: 'Gtc' } }, newClientId())],
      'na',
      null,
    )
    const signature = await signL1Action(localSigner(privateKeyToAccount(secret)), action, nonce, 'Testnet')
    await run(
      name,
      fetch(`${HL}/exchange`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, nonce, signature }),
      }).then((response) => response.status),
    )
  }
  // A sixth significant figure inside the market's price decimals, and a size one decimal finer than szDecimals.
  const figures = far.split('.')[1]?.length ?? 0
  if (figures >= spec.scale.px) throw new Error(`${far} leaves no decimal to put a sixth figure in`)
  await pastTapeChecks('offTick', (Number(far) + 10 ** -figures / 2).toFixed(figures + 1), size)
  await pastTapeChecks('offStep', far, (Number(size) + 10 ** -qty / 2).toFixed(qty + 1))

  // A builder fee above the one the owner approved: 1 bp approved, 2 bp sent. Hyperliquid's builder codes docs ask
  // the builder for 100 USDC of perps account value, so a throwaway builder gets it from the owner and sends it back.
  const ownerWallet = walletFor(privateKeyToAccount(secret), 421_614)
  const builderAccount = privateKeyToAccount(throwaway('hyperliquid-builder', generatePrivateKey) as Hex)
  const builder = builderAccount.address.toLowerCase() as Address
  const approveBuilder = (maxFeeRate: string) => {
    const nonce = Date.now()
    return userAction(
      funded,
      ownerWallet,
      'HyperliquidTransaction:ApproveBuilderFee',
      { hyperliquidChain: 'Testnet', maxFeeRate, builder, nonce },
      { type: 'approveBuilderFee' },
      nonce,
    )
  }
  // The funded account is unified, where Hyperliquid refuses usdSend, so the USDC moves with sendAsset from its
  // spot balance to the builder's perps, and back. Fields from SEND_ASSET_SIGN_TYPES in Hyperliquid's Python SDK.
  const sendAsset = async (
    from: ReturnType<typeof privateKeyToAccount>,
    destination: Address,
    sourceDex: string,
    destinationDex: string,
    amount: string,
  ) => {
    const nonce = Date.now()
    const message = {
      hyperliquidChain: 'Testnet',
      destination,
      sourceDex,
      destinationDex,
      token: USDC_TESTNET,
      amount,
      fromSubAccount: '',
      nonce,
    }
    const hex = await localSigner(from).signTypedData({
      domain: {
        name: 'HyperliquidSignTransaction',
        version: '1',
        chainId: 421_614,
        verifyingContract: '0x0000000000000000000000000000000000000000',
      },
      types: {
        'HyperliquidTransaction:SendAsset': [
          { name: 'hyperliquidChain', type: 'string' },
          { name: 'destination', type: 'string' },
          { name: 'sourceDex', type: 'string' },
          { name: 'destinationDex', type: 'string' },
          { name: 'token', type: 'string' },
          { name: 'amount', type: 'string' },
          { name: 'fromSubAccount', type: 'string' },
          { name: 'nonce', type: 'uint64' },
        ],
      },
      primaryType: 'HyperliquidTransaction:SendAsset',
      message,
    })
    const { r, s, v, yParity } = parseSignature(hex)
    const response = await fetch(`${HL}/exchange`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: { type: 'sendAsset', signatureChainId: '0x66eee', ...message },
        nonce,
        signature: { r, s, v: Number(v ?? BigInt(yParity + 27)) },
      }),
    })
    return response.json()
  }
  await run('fundBuilder', sendAsset(privateKeyToAccount(secret), builder, 'spot', '', '103'))
  await run('approveBuilderFee', approveBuilder('0.01%'))
  const charged = { ...funded, config: { ...funded.config, hyperliquid: { builder: { b: builder, f: 20 } } } }
  const overFee = intentOf(hyperliquid, spec, { price: far, size, ...touch })
  await run('builderFeeAboveApproved', hyperliquid.execute(charged, place(overFee)))
  const strayOverFee = (await openOrders()).filter((order) => order.coin === coin)
  take()
  if (strayOverFee.length > 0)
    await run(
      'cancelAboveApproved',
      exchangeRaw(cancelAction(strayOverFee.map((order) => ({ asset: index, oid: order.oid })))),
    )
  await run('revokeBuilderFee', approveBuilder('0%'))
  const builderState = await hlInfo<{ withdrawable: string }>({ type: 'clearinghouseState', user: builder })
  take()
  const refund = Math.floor(Number(builderState.withdrawable) * 100) / 100
  if (refund > 0) await run('refundBuilder', sendAsset(builderAccount, owner, '', 'spot', String(refund)))
  process.stdout.write(`builder after ${JSON.stringify(await hlInfo({ type: 'clearinghouseState', user: builder }))}\n`)
  take()

  write('hyperliquid', { network: 'testnet', recordedAt: new Date().toISOString(), owner, coin, asset: index, cases })
  const after = await state()
  process.stdout.write(`hyperliquid account after ${JSON.stringify(after)}\n`)
  return {
    orders: after.orders.filter((order) => order.startsWith(`${coin} `)),
    positions: after.positions.filter((position) => position.startsWith(`${coin} `)),
  }
}

const DYDX = 'https://indexer.v4testnet.dydx.exchange/v4'
const DYDX_FAUCET = 'https://faucet.v4testnet.dydx.exchange/faucet/tokens'
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** What v4-client-js resolves or throws, with its byte arrays and bigints written so JSON keeps them. */
function chainReply(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (_k, node: unknown) =>
      node instanceof Uint8Array
        ? { bytes: bytesToHex(node) }
        : typeof node === 'bigint'
          ? { bigint: node.toString() }
          : node,
    ),
  )
}

async function recordDydx() {
  const evm = privateKeyToAccount(throwaway('dydx-evm', generatePrivateKey) as Hex)
  const { mnemonic, address } = await deriveKey(await evm.signTypedData(onboarding('testnet')))
  const subaccount0 = `${DYDX}/addresses/${address}/subaccountNumber/0`
  const funded = async () => {
    if ((await fetch(subaccount0)).ok) return true
    const faucet = await fetch(DYDX_FAUCET, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address, subaccountNumber: 0, amount: 1000 }),
    })
    await faucetAnswer('dydx', faucet)
    if (!faucet.ok) return false
    for (let attempt = 0; !(await fetch(subaccount0)).ok; attempt++) {
      if (attempt === 60) throw new Error(`the indexer never showed a funded subaccount for ${address}`)
      await sleep(10_000)
    }
    return true
  }
  const holdsUsdc = await funded()

  const ticker = 'BTC-USD'
  type M = {
    clobPairId: string
    oraclePrice: string
    atomicResolution: number
    quantumConversionExponent: number
    stepBaseQuantums: number
    subticksPerTick: number
    tickSize: string
    stepSize: string
  }
  const market = (
    (await (await fetch(`${DYDX}/perpetualMarkets?ticker=${ticker}`)).json()) as { markets: Record<string, M> }
  ).markets[ticker]!
  const scale = { px: decimalsOf(market.tickSize), qty: decimalsOf(market.stepSize) }
  const spec = {
    key: marketKey('dydx', 'BTC' as Base),
    venue: 'dydx',
    base: 'BTC' as Base,
    quote: 'USD',
    kind: 'perp',
    venueSymbol: ticker,
    scale,
    tick: { kind: 'fixed', tick: parsePx(market.tickSize, scale) },
    step: parseQty(market.stepSize, scale),
  } as MarketSpec
  const book = (await (await fetch(`${DYDX}/orderbooks/perpetualMarket/${ticker}`)).json()) as {
    asks: { price: string }[]
  }
  const ask = Number(book.asks[0]!.price)
  const tick = Number(market.tickSize)
  const atTick = (px: number) => (Math.floor(px / tick) * tick).toFixed(scale.px)
  const far = atTick(Number(market.oraclePrice) * 0.6)
  const size = '0.001'

  const validator = await validatorOf('testnet')
  let calls: unknown[] = []
  for (const method of ['placeOrder', 'cancelOrder'] as const) {
    const real = validator.post[method].bind(validator.post) as (...args: unknown[]) => Promise<unknown>
    ;(validator.post as unknown as Record<string, unknown>)[method] = async (...args: unknown[]) => {
      try {
        const reply = await real(...args)
        calls.push({ method, reply: chainReply(reply) })
        return reply
      } catch (error) {
        calls.push({ method, thrown: { name: (error as Error).name, message: (error as Error).message } })
        throw error
      }
    }
  }
  const { fetch: indexer, take } = recorder(
    (url) => url.startsWith(`${DYDX}/orders?`) || url.startsWith(`${DYDX}/addresses/`),
  )
  const ctx = (secret: string, dydxAddress: string): VenueContext => ({
    ref: { venue: 'dydx', network: 'testnet', owner: evm.address.toLowerCase() as Address },
    config: {
      mainnet: new Set(),
      hyperliquid: { builder: null },
      dydx: { builder: null },
      orderly: { brokerId: { mainnet: null, testnet: 'demo' } },
    },
    keys: {
      read: () => ({ status: 'linked', public: { address: dydxAddress }, secret }),
      write: () => {},
      clear: () => {},
    },
    fetch: indexer,
  })
  const account = ctx(mnemonic, address)
  const cases: Record<string, { chain: unknown[]; exchanges: Exchange[] }> = {}
  const run = async (name: string, work: () => Promise<unknown>) => {
    await ignoreVerdict(work())
    cases[name] = { chain: calls, exchanges: take() }
    calls = []
    // dYdX limits stateful orders per block, about one a second on testnet.
    await sleep(2500)
  }
  /** The indexer trails the chain by a few blocks, so a lookup waits until it shows the status asked for. */
  const lookupUntil = (intent: OrderIntent, detail: string) => async () => {
    for (let attempt = 0; ; attempt++) {
      const found = await dydx.lookup(account, sentOf(intent))
      if (found.detail === detail || attempt === 20) return found
      take()
      await sleep(2000)
    }
  }
  const place = (intent: OrderIntent): Command => ({ kind: 'place', intent })
  const refOf = (intent: OrderIntent, flags: 0 | 64) =>
    `${ticker}:${clientIdOf(intent.clientId)}:${flags}:${market.clobPairId}` as OrderRef

  const stranger = await deriveKey(await privateKeyToAccount(generatePrivateKey()).signTypedData(onboarding('testnet')))
  const strangerCtx = ctx(stranger.mnemonic, stranger.address)
  await run('unknownAddress', () => dydx.account(strangerCtx))
  await run('lookupUnknown', () => dydx.lookup(account, sentOf(intentOf(dydx, spec, { price: far, size }))))
  await run('unknownAccount', () => dydx.execute(strangerCtx, place(intentOf(dydx, spec, { price: far, size }))))

  if (holdsUsdc) {
    const rest = intentOf(dydx, spec, { price: far, size })
    await run('rest', () => dydx.execute(account, place(rest)))
    await run('lookupResting', lookupUntil(rest, 'Order open'))
    await run('cancel', () => dydx.execute(account, { kind: 'cancel', order: refOf(rest, 64) }))
    await run('lookupCanceled', lookupUntil(rest, 'Order canceled'))
    await run('cancelCanceled', () => dydx.execute(account, { kind: 'cancel', order: refOf(rest, 64) }))

    const taker = intentOf(dydx, spec, { price: atTick(ask * 1.02), size })
    await run('fill', () => dydx.execute(account, place(taker)))
    await run('lookupFilled', lookupUntil(taker, 'Order filled'))
    await run('cancelFilled', () => dydx.execute(account, { kind: 'cancel', order: refOf(taker, 64) }))
    const close = intentOf(dydx, spec, { kind: 'market', side: 'sell', size, reduceOnly: true })
    await run('close', () => dydx.execute(account, place(close)))
    await run('cancelShortTermFilled', () => dydx.execute(account, { kind: 'cancel', order: refOf(close, 0) }))

    await run('insufficientMargin', () =>
      dydx.execute(account, place(intentOf(dydx, spec, { price: far, size: '10' }))),
    )

    const { default: Long } = await import('long')
    const { SubaccountInfo } = await sdk()
    const subaccount = SubaccountInfo.forLocalWallet(await walletOf(mnemonic), 0)
    const clob = {
      clobPairId: Number(market.clobPairId),
      atomicResolution: market.atomicResolution,
      quantumConversionExponent: market.quantumConversionExponent,
      stepBaseQuantums: market.stepBaseQuantums,
      subticksPerTick: market.subticksPerTick,
    }
    const orderQuantums = quantums(parseQty(size, scale), scale, clob)
    const orderSubticks = subticks(parsePx(far, scale), scale, clob)
    const pastTapeChecks = (name: string, rawQuantums: bigint, rawSubticks: bigint) =>
      run(name, () =>
        validator.post.placeOrder(
          subaccount,
          clientIdOf(newClientId()),
          clob.clobPairId,
          // oxlint-disable-next-line typescript/no-unsafe-enum-assignment -- Order_Side lives in @dydxprotocol/v4-proto, which trade does not depend on
          1,
          Long.fromString(rawQuantums.toString(), true),
          Long.fromString(rawSubticks.toString(), true),
          // oxlint-disable-next-line typescript/no-unsafe-enum-assignment -- Order_TimeInForce lives in @dydxprotocol/v4-proto, which trade does not depend on
          0,
          64,
          false,
          undefined,
          Math.floor(Date.now() / 1000) + 3600,
        ),
      )
    await pastTapeChecks('offTick', orderQuantums, orderSubticks + BigInt(market.subticksPerTick) / 2n)
    await pastTapeChecks('offStep', orderQuantums + BigInt(market.stepBaseQuantums) / 2n, orderSubticks)
  }

  write('dydx', { network: 'testnet', recordedAt: new Date().toISOString(), address, ticker, holdsUsdc, cases })
  if (!holdsUsdc) return leftNothing
  const open = (await (
    await fetch(`${DYDX}/orders?address=${address}&subaccountNumber=0&status=OPEN,BEST_EFFORT_OPENED&limit=50`)
  ).json()) as unknown[]
  const sub = (await (await fetch(subaccount0)).json()) as {
    subaccount: { openPerpetualPositions: Record<string, unknown> }
  }
  return { orders: open, positions: Object.keys(sub.subaccount.openPerpetualPositions) }
}

const ORDERLY = 'https://testnet-api.orderly.org'
const ORDERLY_FAUCET = 'https://testnet-operator-evm.orderly.org/v1/faucet/usdc'
const ORDERLY_BROKER = 'demo'

function memoryKeys(): KeySlot {
  let key: StoredKey | null = null
  return { read: () => key, write: (next) => void (key = next), clear: () => void (key = null) }
}

function walletFor(account: ReturnType<typeof privateKeyToAccount>, chainId: number): WalletSigner {
  return {
    address: account.address,
    chainId: async () => chainId,
    switchChain: async () => {},
    signTypedData: (data) => localSigner(account).signTypedData(data as unknown as TypedData),
  }
}

async function recordOrderly() {
  const symbol = 'PERP_BTC_USDC'
  const keep = (url: string) => url.startsWith(ORDERLY) && !url.startsWith(`${ORDERLY}/v1/public/`)
  const { fetch, take } = recorder(keep)
  const ctxOf = (evm: ReturnType<typeof privateKeyToAccount>, keys: KeySlot): VenueContext => ({
    ref: { venue: 'orderly', network: 'testnet', owner: evm.address.toLowerCase() as Address },
    config: {
      mainnet: new Set(),
      hyperliquid: { builder: null },
      dydx: { builder: null },
      orderly: { brokerId: { mainnet: null, testnet: ORDERLY_BROKER } },
    },
    keys,
    fetch,
  })
  const cases: Record<string, { exchanges: Exchange[] }> = {}
  const run = async (name: string, work: () => Promise<unknown>) => {
    await ignoreVerdict(work())
    cases[name] = { exchanges: take() }
  }

  const fresh = privateKeyToAccount(generatePrivateKey())
  const freshCtx = ctxOf(fresh, memoryKeys())
  await run('steps', () => orderly.steps(freshCtx))
  await run('enable', () => orderly.enable(freshCtx, walletFor(fresh, 421_614), () => {}))
  await run('stepsDone', () => orderly.steps(freshCtx))

  const evm = privateKeyToAccount(throwaway('orderly-evm', generatePrivateKey) as Hex)
  const secret = throwaway('orderly-key', () => bytesToHex(orderlyKey().secret))
  const keys = memoryKeys()
  keys.write({ status: 'linked', public: { key: orderlyKey(hexToBytes(secret as Hex)).id }, secret })
  const ctx = ctxOf(evm, keys)
  if ((await orderly.steps(ctx)).some((step) => !step.done))
    await orderly.enable(ctx, walletFor(evm, 421_614), () => {})
  const available = async () => {
    const view = await orderly.account(ctx).catch((error: unknown) => {
      if (error instanceof TradeFailure && error.error.kind === 'unreachable') return null
      throw error
    })
    take()
    return view?.kind === 'live' ? Number(view.snapshot.available) : 0
  }
  const funded = async () => {
    if ((await available()) > 0) return true
    const faucet = await globalThis.fetch(ORDERLY_FAUCET, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chain_id: '421614', user_address: evm.address, broker_id: ORDERLY_BROKER }),
    })
    const granted = await faucetAnswer('orderly', faucet)
    if (!faucet.ok || !(JSON.parse(granted) as { success: boolean }).success) return false
    // The faucet has answered success and still left the holding empty, so the wait is short.
    for (let attempt = 0; (await available()) === 0; attempt++) {
      if (attempt === 6) return false
      await sleep(10_000)
    }
    return true
  }
  const holdsUsdc = await funded()
  take()

  type Info = { quote_tick: number; base_tick: number; price_scope: number; price_range: number }
  const info = ((await (await globalThis.fetch(`${ORDERLY}/v1/public/info/${symbol}`)).json()) as { data: Info }).data
  const mark = (
    (await (await globalThis.fetch(`${ORDERLY}/v1/public/futures/${symbol}`)).json()) as {
      data: { mark_price: number }
    }
  ).data.mark_price
  const scale = { px: decimalsOf(String(info.quote_tick)), qty: decimalsOf(plainDecimal(String(info.base_tick))) }
  const spec = {
    key: marketKey('orderly', 'BTC' as Base),
    venue: 'orderly',
    base: 'BTC' as Base,
    quote: 'USDC',
    kind: 'perp',
    venueSymbol: symbol,
    scale,
    tick: { kind: 'fixed', tick: parsePx(String(info.quote_tick), scale) },
    step: parseQty(plainDecimal(String(info.base_tick)), scale),
  } as MarketSpec
  // Orderly refuses a buy priced below mark * (1 - price_scope), so the resting order sits inside that.
  const far = (mark * (1 - info.price_scope / 2)).toFixed(scale.px)
  const size = (Math.ceil((12 / Number(far)) * 10 ** scale.qty) / 10 ** scale.qty).toFixed(scale.qty)
  const place = (intent: OrderIntent): Command => ({ kind: 'place', intent })
  const orderIdOf = (name: string) => {
    const id = (cases[name]?.exchanges.at(-1)?.response as { data?: { order_id?: number } } | undefined)?.data?.order_id
    if (id === undefined) throw new Error(`${name} has no order_id`)
    return id
  }
  const cancel = (id: number): Command => ({ kind: 'cancel', order: `${symbol}:${id}` as OrderRef })

  if (holdsUsdc) {
    const snapshotOf = (view: AccountView) => (view.kind === 'live' ? view.snapshot : null)
    /** Orderly's account reads trail its matching engine, so a read waits until it shows what the write did. */
    const readUntil = (shows: (snapshot: AccountSnapshot) => boolean) => async () => {
      for (let attempt = 0; ; attempt++) {
        const snapshot = snapshotOf(await orderly.account(ctx))
        if ((snapshot && shows(snapshot)) || attempt === 20) return snapshot
        take()
        await sleep(2000)
      }
    }
    const legsOf = (snapshot: AccountSnapshot) => snapshot.orders.filter((order) => order.exit !== null)
    const restingOf = (snapshot: AccountSnapshot) => snapshot.orders.filter((order) => order.exit === null)
    const clear = async () => {
      const snapshot = snapshotOf(await orderly.account(ctx))
      for (const order of snapshot?.orders ?? []) {
        // A take profit or stop loss leg goes with its whole TP/SL root.
        const [, id, root] = order.ref.split(':')
        await ignoreVerdict(
          orderly.execute(
            ctx,
            root === undefined
              ? cancel(Number(id))
              : { kind: 'cancel', order: `${symbol}:${root}:${root}` as OrderRef },
          ),
        )
      }
      // An IOC limit half Orderly's price range from the mark, as a market close can land past that range's edge.
      for (const position of snapshot?.positions ?? []) {
        const selling = position.side === 'long'
        const reach = Number(position.mark ?? mark) * (selling ? 1 - info.price_range / 2 : 1 + info.price_range / 2)
        await ignoreVerdict(
          orderly.execute(
            ctx,
            place(
              intentOf(orderly, spec, {
                side: selling ? 'sell' : 'buy',
                price: reach.toFixed(scale.px),
                size: position.size,
                tif: 'ioc',
                reduceOnly: true,
              }),
            ),
          ),
        )
      }
      take()
    }
    /**
     * Tape prices a market order at the edge of Orderly's price range from the mark it read, and Orderly refuses it
     * when the mark moves before it lands, so a refused try is dropped and the order goes again.
     */
    const atMarket = (intent: () => OrderIntent) => async () => {
      for (let attempt = 0; ; attempt++) {
        take()
        try {
          return await orderly.execute(ctx, place(intent()))
        } catch (error) {
          const refusal = error instanceof TradeFailure && 'detail' in error.error ? error.error.detail : ''
          process.stdout.write(`orderly market try ${attempt}: ${refusal}\n`)
          if (attempt === 4 || !refusal.includes('price range')) throw error
          await sleep(1000)
        }
      }
    }
    try {
      await clear()
      // A long, a resting buy under it and a take profit for the whole position, each read back once it shows.
      await run(
        'fill',
        atMarket(() => intentOf(orderly, spec, { kind: 'market', size })),
      )
      await run('rest', () => orderly.execute(ctx, place(intentOf(orderly, spec, { price: far, size }))))
      await run(
        'accountOpen',
        readUntil((snapshot) => snapshot.positions.length === 1 && restingOf(snapshot).length === 1),
      )
      const opened = snapshotOf(await orderly.account(ctx))!.positions[0]!
      take()
      // Above the testnet mark and above the replayed book the browser tests trade against, near 80,000, so a browser
      // test sets the same take profit this reads back.
      const takeProfitPx = Math.max(90_000, Math.ceil(mark * 1.2)).toFixed(scale.px)
      await run('takeProfit', () =>
        orderly.execute(ctx, {
          kind: 'protect',
          intent: protectIntent(spec, opened, [], orderly.capabilities, {
            takeProfit: { kind: 'set', px: parsePx(takeProfitPx, scale) },
            stopLoss: { kind: 'keep' },
          }),
        }),
      )
      await run(
        'accountHeld',
        readUntil(
          (snapshot) =>
            snapshot.positions.length === 1 && restingOf(snapshot).length === 1 && legsOf(snapshot).length === 1,
        ),
      )
      await run('cancel', () => orderly.execute(ctx, cancel(orderIdOf('rest'))))
      await run(
        'accountAfterCancel',
        readUntil((snapshot) => restingOf(snapshot).length === 0 && snapshot.positions.length === 1),
      )
      await run(
        'close',
        atMarket(() => intentOf(orderly, spec, { kind: 'market', side: 'sell', size: opened.size, reduceOnly: true })),
      )
      await run(
        'accountAfterClose',
        readUntil((snapshot) => snapshot.positions.length === 0),
      )
    } finally {
      await clear()
    }
  }

  await run('minimumValue', () =>
    orderly.execute(
      ctx,
      place(intentOf(orderly, spec, { price: far, size: (1 / 10 ** scale.qty).toFixed(scale.qty) })),
    ),
  )
  await run('insufficientMargin', () => orderly.execute(ctx, place(intentOf(orderly, spec, { price: far, size: '5' }))))
  await run('reduceOnly', () =>
    orderly.execute(
      ctx,
      place(intentOf(orderly, spec, { side: 'sell', price: (mark * 1.2).toFixed(scale.px), size, reduceOnly: true })),
    ),
  )
  const strayKey = { status: 'linked', public: {}, secret: bytesToHex(orderlyKey().secret) } as const
  await run('unregistered', () =>
    orderly.execute(
      ctxOf(privateKeyToAccount(generatePrivateKey()), { read: () => strayKey, write: () => {}, clear: () => {} }),
      place(intentOf(orderly, spec, { price: far, size })),
    ),
  )

  const key = orderlyKey(hexToBytes(keys.read()!.secret as Hex))
  const pastTapeChecks = (name: string, price: string, quantity: string) =>
    run(name, async () => {
      const body = orderBody({
        symbol,
        clientOrderId: newClientId(),
        type: 'LIMIT',
        side: 'BUY',
        price,
        quantity,
        reduceOnly: false,
      })
      const headers = signRequest(key, accountId(ctx.ref.owner, ORDERLY_BROKER), Date.now(), 'POST', '/v1/order', body)
      await fetch(`${ORDERLY}/v1/order`, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body,
      })
    })
  await pastTapeChecks('offTick', (Number(far) + 10 ** -scale.px / 2).toFixed(scale.px + 1), size)
  await pastTapeChecks('offStep', far, (Number(size) + 10 ** -scale.qty / 2).toFixed(scale.qty + 1))

  const view = await orderly.account(ctx)
  write('orderly', {
    network: 'testnet',
    recordedAt: new Date().toISOString(),
    owner: ctx.ref.owner,
    brokerId: ORDERLY_BROKER,
    symbol,
    holdsUsdc,
    cases,
  })
  if (view.kind === 'live') return { orders: view.snapshot.orders, positions: view.snapshot.positions }
  if (view.kind === 'empty') return leftNothing
  throw new Error(`account reads ${view.kind}`)
}

const only = process.env.RECORD_WRITES

describe.runIf(only)('record write fixtures', () => {
  it.runIf(only === 'hyperliquid')('records hyperliquid on testnet', { timeout: 120_000 }, async () => {
    const keyFile = process.env.RECORD_WRITES_HL_KEY_FILE
    expect(keyFile, 'RECORD_WRITES_HL_KEY_FILE names a funded testnet key').toBeTruthy()
    expect(await recordHyperliquid(keyFile!)).toEqual(leftNothing)
  })

  it.runIf(only === 'dydx')('records dydx on testnet with a faucet account', { timeout: 900_000 }, async () => {
    expect(await recordDydx()).toEqual(leftNothing)
  })

  it.runIf(only === 'orderly')('records orderly on testnet with a faucet account', { timeout: 900_000 }, async () => {
    expect(await recordOrderly()).toEqual(leftNothing)
  })
})
