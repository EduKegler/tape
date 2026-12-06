import { useEffect, useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent, ReactNode } from 'react'
import { RadioGroup } from './primitives'

const rowsIn = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>('[data-row]:not([aria-hidden="true"])')]

const STEPS: Record<string, (at: number, last: number) => number> = {
  ArrowDown: (at, last) => Math.min(at + 1, last),
  ArrowUp: (at) => Math.max(at - 1, 0),
  Home: () => 0,
  End: (_, last) => last,
}

export function useRowKeys() {
  const [inside, setInside] = useState(false)
  const last = useRef<HTMLElement | null>(null)
  const place = useRef(0)
  const watch = useRef<MutationObserver | null>(null)
  const stopWatching = () => {
    watch.current?.disconnect()
    watch.current = null
  }
  useEffect(() => stopWatching, [])
  const keepFocus = (list: HTMLElement) => {
    if (last.current?.isConnected || (document.activeElement && document.activeElement !== document.body)) return
    const rows = rowsIn(list)
    const next = rows[Math.min(place.current, rows.length - 1)]
    if (next) {
      next.focus({ preventScroll: true })
      return
    }
    stopWatching()
    setInside(false)
    list.focus({ preventScroll: true })
  }
  return {
    tabIndex: inside ? -1 : 0,
    onFocus: (event: FocusEvent<HTMLElement>) => {
      const list = event.currentTarget
      if (event.target !== list) {
        last.current = event.target
        place.current = Math.max(rowsIn(list).indexOf(event.target), 0)
        if (!watch.current) {
          watch.current = new MutationObserver(() => keepFocus(list))
          watch.current.observe(list, { childList: true, subtree: true })
        }
        setInside(true)
        return
      }
      const rows = rowsIn(list)
      const back = last.current && rows.includes(last.current) ? last.current : rows[0]
      back?.focus()
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      if (event.currentTarget.contains(event.relatedTarget)) return
      stopWatching()
      setInside(false)
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const step = STEPS[event.key]
      if (!step) return
      const rows = rowsIn(event.currentTarget)
      const to =
        rows[
          step(
            rows.findIndex((row) => row === document.activeElement),
            rows.length - 1,
          )
        ]
      if (!to) return
      event.preventDefault()
      to.focus()
      to.scrollIntoView({ block: 'nearest' })
    },
  }
}

export function Panel({
  title,
  bare = false,
  lead,
  status,
  aside,
  children,
  className = '',
  tone = 'surface',
}: {
  title: string
  bare?: boolean
  lead?: ReactNode
  status?: ReactNode
  aside?: ReactNode
  children: ReactNode
  className?: string
  tone?: 'surface' | 'ticket'
}) {
  return (
    <section
      className={`relative flex h-full min-h-0 flex-col overflow-hidden rounded-lg ${tone === 'ticket' ? 'bg-ticket' : 'bg-surface'} ${className}`}
    >
      {bare && <h2 className="sr-only top-0 left-1">{title}</h2>}
      {!bare && (
        <header className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-rule px-3 py-1.5 lg:h-11 lg:flex-nowrap lg:py-0">
          <div
            className={`flex min-w-0 gap-x-2 ${lead ? 'flex-wrap items-center self-stretch lg:flex-nowrap' : 'flex-wrap items-baseline'}`}
          >
            <h2 className={lead ? 'sr-only' : 'text-base/none font-semibold whitespace-nowrap text-level1'}>{title}</h2>
            {lead}
            {status}
          </div>
          {aside !== undefined && <div className="shrink-0 whitespace-nowrap">{aside}</div>}
        </header>
      )}
      <div className="relative min-h-0 flex-1">{children}</div>
    </section>
  )
}

const TAB_GAP = { roomy: 'gap-5', snug: 'gap-3' } as const

export const PILL_GROUP = 'flex items-center gap-0.5 rounded-md bg-inset p-0.5'

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  tabs,
  pills = false,
}: {
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (v: T) => void
  label: string
  tabs?: keyof typeof TAB_GAP
  pills?: boolean | 'small'
}) {
  return (
    <RadioGroup
      label={label}
      value={value}
      options={options}
      onChange={onChange}
      look={tabs ? 'tab' : pills === 'small' ? 'chip' : pills ? 'pill' : 'toggle'}
      className={
        tabs ? `flex items-stretch self-stretch ${TAB_GAP[tabs]}` : pills ? PILL_GROUP : 'flex items-center gap-3'
      }
    />
  )
}
