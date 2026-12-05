const DAY_MS = 86_400_000

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export function presets(now: number): { label: string; from?: string; to?: string }[] {
  const year = new Date(now).getUTCFullYear()
  return [
    { label: '30d', from: utcDay(now - 29 * DAY_MS) },
    { label: '90d', from: utcDay(now - 89 * DAY_MS) },
    { label: 'YTD', from: `${year}-01-01` },
    { label: String(year - 1), from: `${year - 1}-01-01`, to: `${year - 1}-12-31` },
    { label: 'All' },
  ]
}
