import { PINNED_BASES, VENUE_IDS, isBase, isVenueId } from '@tape/core/ids'
import type { VenueId } from '@tape/core/ids'

export type MarketNames = Readonly<Record<VenueId, readonly string[]>>

/** What the server says about a path before it renders it. `move` is the same market under the letter case its venue uses. */
export type Listing = { readonly kind: 'pass' } | { readonly kind: 'unlisted' } | { readonly kind: 'move'; to: string }

const PASS: Listing = { kind: 'pass' }

function decoded(part: string): string {
  try {
    return decodeURIComponent(part)
  } catch {
    return ''
  }
}

/** Reads market paths against `names`. The pinned markets always pass, so a wrong file cannot take them out of a search engine. */
export function createListing(names: MarketNames): (pathname: string) => Listing {
  const known = new Map(VENUE_IDS.map((venue) => [venue, new Set<string>([...PINNED_BASES, ...names[venue]])] as const))
  return (pathname) => {
    const [, venue = '', name = '', ...rest] = pathname.split('/')
    const base = decoded(name)
    if (rest.length > 0 || !isVenueId(venue) || !isBase(base)) return PASS
    const listed = known.get(venue)!
    if (listed.has(base)) return PASS
    const lower = base.toLowerCase()
    const [match, ...others] = [...listed].filter((other) => other.toLowerCase() === lower)
    return match && others.length === 0 ? { kind: 'move', to: `/${venue}/${match}` } : { kind: 'unlisted' }
  }
}
