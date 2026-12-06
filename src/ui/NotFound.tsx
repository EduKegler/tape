import { Link } from '@tanstack/react-router'
import { PageNotice } from './PageNotice'
import { StatusBar } from './StatusBar'

export function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-ground">
      <PageNotice heading="Page not found">
        <p className="text-sm text-level3">Tape has no page at this address.</p>
        <Link to="/" className="text-level3 hover:text-level1">
          Back to trading
        </Link>
      </PageNotice>
      <StatusBar />
    </div>
  )
}
