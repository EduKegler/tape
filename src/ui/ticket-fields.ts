export const FIELD_LABEL = {
  price: 'Price',
  size: 'Size',
  tif: 'Time in force',
  takeProfits: 'Take profits',
  stopLoss: 'Stop loss',
  start: 'Start price',
  end: 'End price',
  count: 'Orders',
  skew: 'Size skew',
  retracement: 'Retracement',
  activation: 'Activation price',
} as const
export const hasLabel = (name: string): name is keyof typeof FIELD_LABEL => Object.hasOwn(FIELD_LABEL, name)
export const takeProfitLabel = (index: number, count: number) =>
  count > 1 ? `Take profit ${index + 1}` : 'Take profit'

export function fixText(invalid: string, takeProfits: number): string {
  const labels = invalid.split(' ').map((name) => {
    const row = /^takeProfits\[(\d+)\]\.(price|share)$/.exec(name)
    if (row) return row[2] === 'price' ? takeProfitLabel(Number(row[1]), takeProfits) : `Size ${Number(row[1]) + 1} (%)`
    return hasLabel(name) ? FIELD_LABEL[name] : name
  })
  return `Fix ${labels.join(' and ').toLowerCase()} to send.`
}
