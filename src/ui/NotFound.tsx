import { BackToTrading } from './BackToTrading'
import { PageNotice } from './PageNotice'
import { StatusBar } from './StatusBar'

export function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-ground">
      <PageNotice heading="Page not found">
        <p className="text-sm text-level3">Tape has no page at this address.</p>
        <BackToTrading />
      </PageNotice>
      <StatusBar />
    </div>
  )
}
