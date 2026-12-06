import { useNavigate } from '@tanstack/react-router'
import type { Base, VenueId } from '@tape/core/ids'
import { useFrame } from '#/client/hooks'
import type { CompareRow } from '#/core/topics'
import { VENUES } from '#/site'
import { Panel, useRowKeys } from './Panel'
import { TopicStatus } from './PanelStatus'
import { Table } from './primitives'
import type { Column } from './primitives'

const listed = (row: CompareRow) => row.status !== 'unlisted'
const reconnecting = (row: CompareRow) => listed(row) && row.status !== 'live' && row.bid !== ''

function Dim({ row, children }: { row: CompareRow; children: string }) {
  return reconnecting(row) ? <span className="text-level3">{children}</span> : children
}

function Quote({ row, value, best, side }: { row: CompareRow; value: string; best: boolean; side: 'bid' | 'ask' }) {
  if (!best) return <Dim row={row}>{value || '—'}</Dim>
  return (
    <span className={side === 'bid' ? 'text-bid' : 'text-ask'}>
      <span aria-hidden className="mr-1 text-xs">
        ●
      </span>
      <span className="sr-only">Best {side} </span>
      {value}
    </span>
  )
}

const columns: Column<CompareRow>[] = [
  { header: 'Venue', cell: (row) => VENUES[row.venue].label },
  {
    header: 'Bid',
    cell: (row) =>
      listed(row) ? (
        <Quote row={row} value={row.bid} best={row.bestBid} side="bid" />
      ) : (
        <span className="text-level3">Not shown</span>
      ),
  },
  { header: 'Ask', cell: (row) => listed(row) && <Quote row={row} value={row.ask} best={row.bestAsk} side="ask" /> },
  { header: 'Basis', cell: (row) => listed(row) && <Dim row={row}>{row.basisBps || '—'}</Dim> },
]
const NO_ROWS: readonly CompareRow[] = []

export function Compare({ base, current }: { base: Base; current: VenueId }) {
  const rows = useFrame({ kind: 'compare', base }, (frame) => frame?.rows ?? NO_ROWS)
  const navigate = useNavigate()
  const keys = useRowKeys()
  return (
    <Panel
      title="Venues"
      status={<TopicStatus topic={{ kind: 'compare', base }} />}
      aside={<span className="text-xs text-level3">{base} · basis in bps</span>}
    >
      <div role="group" aria-label="Venue list" {...keys} className="overflow-x-auto pb-1.5">
        <Table
          rows={rows}
          rowKey={(row) => row.venue}
          columns={columns}
          isCurrent={(row) => row.venue === current}
          onRowClick={(row) =>
            listed(row)
            && void navigate({ to: '/$venue/$base', params: { venue: row.venue, base }, search: (search) => search })
          }
        />
      </div>
    </Panel>
  )
}
