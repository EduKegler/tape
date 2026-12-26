import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { PINNED_BASES, VENUE_IDS } from '@tape/core/ids'
import type { Base, VenueId } from '@tape/core/ids'
import { fromKeys } from '@tape/core/record'
import { recordedRules, rulesOf } from '@tape/venues/rules'
import { NETWORK, VENUES } from '#/site'
import { sendsOrders } from '#/trade/config'
import { aboutText } from './about-text'
import { Panel } from './Panel'
import { marketQuery } from './queries'

const LABELS = fromKeys(VENUE_IDS, (venue) => VENUES[venue].label)

const LINKS_PER_VENUE = 2

export function About({ venue, base }: { venue: VenueId; base: Base }) {
  const spec = useQuery(marketQuery(venue, base)).data
  const recorded = NETWORK === 'mainnet' ? recordedRules(venue, base) : null
  const text = aboutText({
    venue,
    base,
    network: NETWORK,
    label: LABELS[venue],
    host: new URL(VENUES[venue].url).hostname,
    rules: spec ? rulesOf(spec) : recorded,
    sendsOrders: sendsOrders(venue),
  })
  const elsewhere = VENUE_IDS.filter((other) => other !== venue).flatMap((other) =>
    PINNED_BASES.filter((pinned) => pinned !== base)
      .slice(0, LINKS_PER_VENUE)
      .map((pinned) => ({ venue: other, base: pinned })),
  )
  const columns =
    text.market.length > text.feed.length ? 'xl:grid-cols-[1.4fr_1fr_18rem]' : 'xl:grid-cols-[1fr_1.4fr_18rem]'
  return (
    <Panel title={`About ${base} on ${LABELS[venue]}`}>
      <div className="px-3 py-2 text-sm/snug text-level2 lg:h-full lg:overflow-y-auto">
        <div className={`flex flex-col gap-3 xl:grid xl:gap-4 ${columns}`}>
          <p className="tabular-nums">{text.market}</p>
          <p className="tabular-nums">{text.feed}</p>
          <div>
            <p>{text.live}</p>
            <ul aria-label="Other markets" className="grid grid-cols-[auto_auto] justify-start gap-x-3">
              {elsewhere.map((market) => (
                <li key={`${market.venue}:${market.base}`}>
                  <Link
                    to="/$venue/$base"
                    params={market}
                    className="flex h-7.5 items-center text-level3 hover:text-level1"
                  >
                    {market.base} on {LABELS[market.venue]}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </Panel>
  )
}
