import type { ReactNode } from 'react'

// Screen readers announce a live region's text only when the region was in the page before the text arrived.
export function LiveSlot({
  status = false,
  assertive = false,
  className = '',
  children,
}: {
  status?: boolean
  assertive?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      role={status ? 'status' : undefined}
      aria-live={assertive ? 'assertive' : 'polite'}
      className={`empty:sr-only ${className}`}
    >
      {children}
    </div>
  )
}
