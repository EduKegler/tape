import { describe, expect, it } from 'vitest'
import { fixText } from './ticket-fields'

// The labels are the ones the trader reads on the ticket form.
describe('fix text', () => {
  it('names every field to fix', () => {
    expect(fixText('price size', 1)).toBe('Fix price and size to send.')
  })

  it('leaves the number off a lone take profit', () => {
    expect(fixText('takeProfits[0].price', 1)).toBe('Fix take profit to send.')
  })

  it('numbers a take profit among several, from one', () => {
    expect(fixText('takeProfits[1].price', 2)).toBe('Fix take profit 2 to send.')
    expect(fixText('takeProfits[1].share', 2)).toBe('Fix size 2 (%) to send.')
  })
})
