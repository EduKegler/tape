import { VENUE_IDS } from '@tape/core/ids'
import type { VenueId } from '@tape/core/ids'
import { venues } from '@tape/venues/index'
import { NETWORK } from '#/site'
import { RECORDED_AT } from './clock'
import { CONTROL } from './control'
import type { Command, Playback, Probe, ProbeResult } from './control'
import { createFeed, restRecording } from './feed'
import type { Feed } from './feed'
import { recording, replayFetch } from './recordings'

const urls = venues(NETWORK)
const open = new Set<Feed>()
let looping = import.meta.env.DEV
const down = new Set<VenueId>()
const failing = new Set<string>()
const sockets = new Set<ReplayWebSocket>()
const realFetch = globalThis.fetch.bind(globalThis)
const RealWebSocket = globalThis.WebSocket

class ReplayWebSocket {
  static readonly OPEN = 1
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  readonly venue: VenueId
  private readonly feed: Feed

  constructor(url: string) {
    const venue = VENUE_IDS.find((id) => urls[id].url === url)
    if (!venue) throw new Error(`no recording for ${url}`)
    this.venue = venue
    const frames = (recording(`${venue}.ws.jsonl`) ?? '').trim().split('\n')
    this.feed = createFeed(
      frames,
      {
        send: (data) => this.onmessage?.({ data }),
        close: () => this.closed(),
      },
      () => looping,
    )
    sockets.add(this)
    if (!down.has(venue)) this.connect()
  }

  connect() {
    open.add(this.feed)
    setTimeout(() => {
      this.readyState = 1
      this.onopen?.()
    }, 0)
  }

  drop() {
    this.feed.drop()
  }

  again() {
    this.feed.again()
  }

  send(data: string) {
    this.feed.receive(data)
  }

  close() {
    this.feed.stop()
    this.closed()
  }

  private closed() {
    if (this.readyState === 3) return
    this.readyState = 3
    open.delete(this.feed)
    sockets.delete(this)
    setTimeout(() => this.onclose?.(), 0)
  }
}

async function reaches({ http, socket }: Probe): Promise<ProbeResult> {
  const fetched = await realFetch(http, { method: 'POST', body: '{}' }).then(
    () => true,
    () => false,
  )
  const opened = await new Promise<boolean>((resolve) => {
    const ws = new RealWebSocket(socket)
    ws.onopen = () => {
      ws.close()
      resolve(true)
    }
    ws.onerror = () => resolve(false)
  })
  return { fetched, opened }
}

const startedAt = performance.now()
Date.now = () => Math.round(RECORDED_AT + performance.now() - startedAt)
const replayOrFail: typeof fetch = (input, init) => {
  const url = input instanceof Request ? input.url : input.toString()
  const name = restRecording(url, typeof init?.body === 'string' ? init.body : null)
  return name && failing.has(name) ? Promise.resolve(new Response('', { status: 503 })) : replayFetch(input, init)
}

Object.assign(globalThis, { WebSocket: ReplayWebSocket, fetch: replayOrFail })

const control = new BroadcastChannel(CONTROL)
control.onmessage = async (event: MessageEvent<Command>) => {
  if (event.data.loop !== undefined) looping = event.data.loop
  if (event.data.probe) control.postMessage({ reached: await reaches(event.data.probe) })
  if (event.data.drop) {
    down.add(event.data.drop)
    for (const socket of sockets) if (socket.venue === event.data.drop) socket.drop()
  }
  if (event.data.again) for (const socket of sockets) if (socket.venue === event.data.again) socket.again()
  if (event.data.restore) {
    down.delete(event.data.restore)
    for (const socket of sockets) if (socket.venue === event.data.restore && socket.readyState === 0) socket.connect()
  }
  if (event.data.failRecording) failing.add(event.data.failRecording)
  if (event.data.serveRecording) failing.delete(event.data.serveRecording)
  if (event.data.playback) {
    const playback: Playback = { sockets: open.size, playing: [...open].filter((feed) => !feed.played()).length }
    control.postMessage({ playback })
  }
}
