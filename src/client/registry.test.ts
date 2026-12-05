import { describe, expect, it } from 'vitest'
import { marketKey, toTabId } from '@tape/core/ids'
import type { Base } from '@tape/core/ids'
import type { ExceptionEvent } from '#/analytics/exception'
import type { HubStats, HubToTab, TabToHub } from '#/core/protocol'
import { topicKey } from '#/core/topics'
import type { Topic, TradesFrame } from '#/core/topics'
import { createRegistry } from './registry'
import type { Lifecycle, TabPort } from './registry'

const btc: Topic = { kind: 'trades', market: marketKey('hyperliquid', 'BTC' as Base) }
const eth: Topic = { kind: 'trades', market: marketKey('hyperliquid', 'ETH' as Base) }
const tradesFrame = (topic: Topic, last: string): TradesFrame => ({
  kind: 'trades',
  key: topicKey(topic),
  version: 1,
  status: 'live',
  liveAt: 0,
  rows: [],
  last,
  lastSide: null,
})
const flush = () => Promise.resolve()

interface FakePort extends TabPort {
  readonly posted: TabToHub[]
  deliver: (message: HubToTab) => void
  closed: number
}

function setup() {
  const ports: FakePort[] = []
  const frames: (() => void)[] = []
  const reported: ExceptionEvent[] = []
  const handlers: { restore: (() => void)[] } = { restore: [] }
  let tabs = 0
  const connect = (): TabPort => {
    const port: FakePort = {
      mode: 'shared',
      posted: [],
      deliver: () => {},
      closed: 0,
      post: (message) => port.posted.push(message),
      close: () => port.closed++,
      listen: (onMessage) => {
        port.deliver = onMessage
      },
    }
    ports.push(port)
    return port
  }
  const life: Lifecycle = {
    holdLiveness: (_tab, ready) => ready(),
    newTabId: () => toTabId(`tab-${++tabs}`),
    isVisible: () => true,
    requestFrame: (callback) => frames.push(callback),
    onVisibility: () => {},
    onPageHide: () => {},
    onPageRestore: (callback) => handlers.restore.push(callback),
  }
  const client = createRegistry(connect, life, (event) => reported.push(event))
  const port = () => ports.at(-1)!
  const paint = () => frames.splice(0).forEach((callback) => callback())
  return { client, ports, port, paint, reported, restore: () => handlers.restore.forEach((callback) => callback()) }
}

describe('registry', () => {
  it('says hello and wants nothing yet', () => {
    const { port } = setup()
    expect(port().posted).toEqual([
      { t: 'hello', tab: 'tab-1', visible: true },
      { t: 'want', topics: [] },
    ])
  })

  it('wants a topic while it is held, and clears its frame once let go', async () => {
    const { client, port, paint } = setup()
    const release = client.retain(btc)
    await flush()
    expect(port().posted.at(-1)).toEqual({ t: 'want', topics: [btc] })
    port().deliver({ t: 'frames', frames: [tradesFrame(btc, '80000')] })
    paint()
    release()
    await flush()
    expect(port().posted.at(-1)).toEqual({ t: 'want', topics: [] })
    expect(client.store(btc).get()).toBeNull()
  })

  it('shows a held topic’s frame only on the next paint, and drops frames for topics no one holds', async () => {
    const { client, port, paint } = setup()
    client.retain(btc)
    await flush()
    port().deliver({ t: 'frames', frames: [tradesFrame(btc, '80000'), tradesFrame(eth, '3000')] })
    expect(client.store(btc).get()).toBeNull()
    paint()
    expect(client.store(btc).get()?.last).toBe('80000')
    expect(client.store(eth).get()).toBeNull()
  })

  it('keeps the hub stats and passes on the hub’s exceptions', () => {
    const { client, port, reported } = setup()
    const stats: HubStats = {
      mode: 'shared',
      tabs: 1,
      sockets: 2,
      streams: 3,
      wantedVenues: 6,
      messagesPerSecond: 4,
      framesPerSecond: 5,
      readErrors: [],
    }
    const event: ExceptionEvent = {
      event: '$exception',
      type: 'TypeError',
      value: 'in the hub',
      handled: false,
      source: 'hub',
      frames: [],
    }
    port().deliver({ t: 'stats', stats })
    port().deliver({ t: 'exception', event })
    expect(client.stats.get()).toEqual(stats)
    expect(reported).toEqual([event])
  })

  // A page restored from the back-forward cache has lost its connection to the shared worker (MDN, pageshow and persisted).
  it('connects again and wants what it held when the page comes back from the back-forward cache', async () => {
    const { client, ports, port, restore } = setup()
    client.retain(btc)
    await flush()
    const before = port()
    restore()
    expect(before.closed).toBe(1)
    expect(ports).toHaveLength(2)
    expect(port().posted).toEqual([
      { t: 'hello', tab: 'tab-2', visible: true },
      { t: 'want', topics: [btc] },
    ])
  })
})
