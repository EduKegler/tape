import { describe, expect, it } from 'vitest'
import { presets } from './history-presets'

const byLabel = (now: number) => new Map(presets(now).map((preset) => [preset.label, preset]))

describe('history presets', () => {
  // 1 March 2026 at noon UTC; 2026 is not a leap year, so February has 28 days.
  const now = Date.UTC(2026, 2, 1, 12)

  it('starts 30d on the 29th day back, so today counts as one of the thirty', () => {
    // 1 March − 1 day = 28 February, − 28 more = 31 January.
    expect(byLabel(now).get('30d')).toEqual({ label: '30d', from: '2026-01-31' })
  })

  it('starts 90d on the 89th day back', () => {
    // 1 March − 29 days = 31 January, − 31 = 31 December, − 29 = 2 December.
    expect(byLabel(now).get('90d')).toEqual({ label: '90d', from: '2025-12-02' })
  })

  it('offers the year so far, the whole year before and everything', () => {
    const ranges = byLabel(now)
    expect(ranges.get('YTD')).toEqual({ label: 'YTD', from: '2026-01-01' })
    expect(ranges.get('2025')).toEqual({ label: '2025', from: '2025-01-01', to: '2025-12-31' })
    expect(ranges.get('All')).toEqual({ label: 'All' })
  })

  it('takes the year from the UTC calendar, not the local one', () => {
    expect(byLabel(Date.UTC(2026, 11, 31, 23, 30)).get('YTD')?.from).toBe('2026-01-01')
    expect(byLabel(Date.UTC(2027, 0, 1, 0, 30)).get('YTD')?.from).toBe('2027-01-01')
  })
})
