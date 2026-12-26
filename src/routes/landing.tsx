import { createFileRoute } from '@tanstack/react-router'
import { Landing } from '#/landing/Landing'
import { TRADES_ON } from '#/landing/words'
import { landingHead } from '#/seo'
import { NETWORK, SITE_URL } from '#/site'

export const Route = createFileRoute('/landing')({
  head: () => landingHead(NETWORK, SITE_URL, TRADES_ON),
  component: Landing,
})
