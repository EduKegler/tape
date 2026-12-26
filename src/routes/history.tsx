import { createFileRoute } from '@tanstack/react-router'
import { historyHead } from '#/seo'
import { NETWORK } from '#/site'
import { BackToTrading } from '#/ui/BackToTrading'
import { Brand } from '#/ui/Header'
import { History } from '#/ui/History'
import { historySearch } from '#/ui/history-search'
import { StatusBar } from '#/ui/StatusBar'
import { WalletButton } from '#/wallet/Wallet'

export const Route = createFileRoute('/history')({
  validateSearch: historySearch,
  head: () => historyHead(NETWORK),
  component: HistoryRoute,
})

function HistoryRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 bg-surface px-4 py-2">
        <Brand />
        <h1 className="text-base text-level1">History</h1>
        <BackToTrading />
        <div className="ml-auto">
          <WalletButton />
        </div>
      </header>
      <History search={search} onSearch={(next) => void navigate({ search: next, replace: true })} />
      <StatusBar />
    </div>
  )
}
