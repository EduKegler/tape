// Writes src/market-names.json, the markets the server answers with 200. Run it with `pnpm market-names`.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { format, resolveConfig } from 'prettier'
import { runnerImport } from 'vite'
import { PINNED_BASES, VENUE_IDS } from '../packages/core/src/ids.ts'
import type { VenueId } from '../packages/core/src/ids.ts'
import type * as Venues from '../packages/venues/src/index.ts'
import type { MarketNames } from '../src/listing.ts'

/** Delistings come a few at a time. A bigger loss is more likely a venue in trouble or a reply Tape stopped reading. */
const MOST_LOST = 0.1

/** Says why `found` must not replace `before`, or nothing when it can. */
export function refusals(before: MarketNames, found: MarketNames, acceptSmaller = false): string[] {
  return VENUE_IDS.flatMap((venue) => {
    const absent = PINNED_BASES.filter((base) => !found[venue].includes(base))
    if (absent.length > 0) return [`${venue} does not list ${absent.join(', ')}`]
    const [had, has] = [before[venue].length, found[venue].length]
    return !acceptSmaller && has < had * (1 - MOST_LOST) ? [`${venue} went from ${had} markets to ${has}`] : []
  })
}

async function readVenues(): Promise<MarketNames> {
  const adapters = fileURLToPath(new URL('../packages/venues/src/index.ts', import.meta.url))
  const { module } = await runnerImport<typeof Venues>(adapters)
  const mainnet = module.venues('mainnet')
  const read = async (venue: VenueId) => {
    const groups = await mainnet[venue].fetchMarkets(fetch, AbortSignal.timeout(30_000)).catch((error: unknown) => {
      throw new Error(`${venue} did not answer`, { cause: error })
    })
    const names = groups.flatMap((group) => group.markets.map((market): string => market.base))
    return [...new Set(names)].sort()
  }
  const [binance, hyperliquid, dydx, orderly] = await Promise.all([
    read('binance'),
    read('hyperliquid'),
    read('dydx'),
    read('orderly'),
  ])
  return { binance, hyperliquid, dydx, orderly }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = fileURLToPath(new URL('../src/market-names.json', import.meta.url))
  const before = JSON.parse(readFileSync(file, 'utf8')) as MarketNames
  const found = await readVenues()
  const problems = refusals(before, found, process.argv.includes('--accept-smaller'))
  if (problems.length > 0) {
    console.error(`Left src/market-names.json as it was:\n${problems.join('\n')}`)
    process.exit(1)
  }
  writeFileSync(file, await format(JSON.stringify(found), { ...(await resolveConfig(file)), filepath: file }))
  for (const venue of VENUE_IDS) {
    const added = found[venue].filter((name) => !before[venue].includes(name))
    const gone = before[venue].filter((name) => !found[venue].includes(name))
    console.log(
      `${venue}: ${found[venue].length} markets, new: ${added.join(' ') || 'none'}, gone: ${gone.join(' ') || 'none'}`,
    )
  }
}
