import { VENUE_IDS } from '@tape/core/ids'
import type { VenueId } from '@tape/core/ids'

export interface Lights {
  readonly hovered: VenueId | null
  readonly focused: VenueId | null
  /** Stays lit until it is pressed again, Escape, or a press elsewhere. */
  readonly pressed: VenueId | null
}

export const NOT_LIT: Lights = { hovered: null, focused: null, pressed: null }

export function litOf({ hovered, focused, pressed }: Lights): number | null {
  const venue = hovered ?? focused ?? pressed
  return venue && VENUE_IDS.indexOf(venue)
}
