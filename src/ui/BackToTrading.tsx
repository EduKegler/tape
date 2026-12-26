import { Link } from '@tanstack/react-router'
import { toBase } from '@tape/core/ids'

const MARKET = { venue: 'hyperliquid', base: toBase('BTC') } as const

export function BackToTrading() {
  return (
    <Link to="/$venue/$base" params={MARKET} className="text-level3 hover:text-level1">
      Back to trading
    </Link>
  )
}
