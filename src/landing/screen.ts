import { useSyncExternalStore } from 'react'

/** The page has its own, shorter version for phones up to this width. The styles repeat it. */
export const PHONE = '(max-width: 640px)'
/** A phone in either position. */
export const HANDSET = `${PHONE}, (max-height: 500px) and (pointer: coarse)`

/** Null on the server and in the first render, when the screen is not known yet. */
export const useScreen = (query: string): boolean | null =>
  useSyncExternalStore(
    (onChange) => {
      const list = matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    () => matchMedia(query).matches,
    () => null,
  )
