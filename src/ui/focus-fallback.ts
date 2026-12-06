import { useCallback } from 'react'

/** Where the last focused control sat: its table row, its cell in that row and its place among the cell's buttons. */
interface Place {
  readonly row: number
  readonly cell: number
  readonly button: number
}

const indexIn = (list: Iterable<Element>, item: Element | null) => (item ? [...list].indexOf(item) : -1)

function placeOf(element: HTMLElement, root: HTMLElement): Place | null {
  const cell = element.closest('td')
  const row = cell?.closest('tr')
  if (!cell || !row || !root.contains(row)) return null
  return {
    row: indexIn(root.querySelectorAll('tbody > tr'), row),
    cell: indexIn(row.children, cell),
    button: indexIn(cell.querySelectorAll('button'), element.closest('button')),
  }
}

/** The control in the same place of the row that now sits where the gone one did, else the checked view tab. */
function fallbackIn(root: HTMLElement, place: Place | null): HTMLElement | null {
  const rows = root.querySelectorAll<HTMLTableRowElement>('tbody > tr')
  const row = place && rows.length > 0 ? rows[Math.min(place.row, rows.length - 1)] : undefined
  const buttons = row?.children[place?.cell ?? -1]?.querySelectorAll<HTMLButtonElement>('button')
  const button = buttons?.[place?.button ?? -1] ?? buttons?.[0]
  return button ?? root.querySelector<HTMLElement>('[role="radiogroup"] [aria-checked="true"]')
}

/**
 * Keeps focus inside a root when the control that held it leaves the page, as a canceled order's row, a closed
 * position's row with the panel it opened, or a revoked key's button does.
 */
function focusFallback(root: HTMLElement) {
  let last: { readonly element: HTMLElement; readonly place: Place | null } | null = null
  let inside = false
  const record = (event: FocusEvent) => {
    if (!(event.target instanceof HTMLElement)) return
    last = { element: event.target, place: placeOf(event.target, root) }
    inside = true
  }
  const leave = (event: FocusEvent) => {
    const to = event.relatedTarget instanceof Node ? event.relatedTarget : null
    const left = event.target instanceof HTMLElement ? event.target : null
    const opened = left?.getAttribute('aria-controls')
    if (to && (root.contains(to) || (opened && document.getElementById(opened)?.contains(to)))) return
    // Chromium blurs a focused control while it removes it, before it leaves the page.
    if (!to && left)
      queueMicrotask(() => {
        if (left.isConnected) inside = false
      })
    else inside = false
  }
  const watch = new MutationObserver(() => {
    const active = document.activeElement
    if (!inside || !last || last.element.isConnected || (active && active !== document.body)) return
    fallbackIn(root, last.place)?.focus()
  })
  root.addEventListener('focusin', record)
  root.addEventListener('focusout', leave)
  watch.observe(root, { childList: true, subtree: true })
  return () => {
    root.removeEventListener('focusin', record)
    root.removeEventListener('focusout', leave)
    watch.disconnect()
  }
}

/** A ref for the root to keep focus in. */
export function useFocusFallback() {
  return useCallback((root: HTMLElement | null) => (root ? focusFallback(root) : undefined), [])
}
