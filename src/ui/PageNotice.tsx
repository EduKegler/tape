import type { ReactNode } from 'react'

export function PageNotice({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-lg text-level1">{heading}</h1>
      {children}
    </main>
  )
}
