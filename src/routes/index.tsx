import { createFileRoute, redirect } from '@tanstack/react-router'
import { toBase } from '@tape/core/ids'
import { campaign } from '#/analytics/campaign'
import { Landing } from '#/landing/Landing'
import { TRADES_ON } from '#/landing/words'
import { homeHead } from '#/seo'
import { NETWORK, SITE_URL } from '#/site'

export const Route = createFileRoute('/')({
  // The landing page never says testnet, so test prices on it would pass for real ones.
  beforeLoad: ({ location }): void => {
    if (NETWORK === 'testnet')
      throw redirect({
        to: '/$venue/$base',
        params: { venue: 'hyperliquid', base: toBase('BTC') },
        search: { interval: '1m', ...campaign(location.searchStr) },
      })
  },
  head: () => homeHead(NETWORK, SITE_URL, TRADES_ON),
  component: Landing,
})
