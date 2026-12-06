import { useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'

const REPLAYED = new Set(['slip-feed', 'print'])

export function useSlipFeed(ref: RefObject<HTMLElement | null>, lines: number) {
  const shown = useRef(lines)
  useLayoutEffect(() => {
    if (shown.current === lines) return
    shown.current = lines
    for (const animation of ref.current?.getAnimations({ subtree: true }) ?? [])
      if (animation instanceof CSSAnimation && REPLAYED.has(animation.animationName)) animation.play()
  }, [ref, lines])
}
