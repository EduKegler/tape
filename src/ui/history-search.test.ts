import { describe, expect, it } from 'vitest'
import { historySearch } from './history-search'

describe('history search', () => {
  it('keeps a period of two days that exist', () => {
    expect(historySearch.parse({ from: '2026-02-10', to: '2026-02-11' })).toMatchObject({
      from: '2026-02-10',
      to: '2026-02-11',
    })
  })

  it('drops a day the calendar does not have, instead of reading it as March 2', () => {
    expect(historySearch.parse({ from: '2026-02-30' }).from).toBeUndefined()
  })

  it('drops month 13 and day 00', () => {
    const search = historySearch.parse({ from: '2026-13-01', to: '2026-02-00' })
    expect(search.from).toBeUndefined()
    expect(search.to).toBeUndefined()
  })

  it('drops a day written without leading zeros', () => {
    expect(historySearch.parse({ from: '2026-2-1' }).from).toBeUndefined()
  })

  it('drops the end of a period that ends before it starts', () => {
    const search = historySearch.parse({ from: '2026-03-01', to: '2026-02-01' })
    expect(search.from).toBe('2026-03-01')
    expect(search.to).toBeUndefined()
  })

  it('keeps a period of a single day', () => {
    expect(historySearch.parse({ from: '2026-02-10', to: '2026-02-10' })).toMatchObject({
      from: '2026-02-10',
      to: '2026-02-10',
    })
  })

  it('reads every venue, every kind and totals by venue when the link says nothing', () => {
    expect(historySearch.parse({})).toMatchObject({ venue: 'all', kind: 'all', totals: 'venue' })
  })
})
