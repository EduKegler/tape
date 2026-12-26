import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { BTC } from './market'
import styles from './landing.module.css'

export const SOURCE = 'https://github.com/EduKegler/tape'

export function OpenBook() {
  return (
    <Link to="/$venue/$base" params={{ venue: 'hyperliquid', base: BTC }} className={`${styles.button} ${styles.main}`}>
      Open the order book
    </Link>
  )
}

export function SourceLink({ children }: { readonly children: ReactNode }) {
  return (
    <a href={SOURCE} className={`${styles.button} ${styles.second}`}>
      {children}
    </a>
  )
}
