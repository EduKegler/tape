import { expect, openMarket, panel, test } from './fixtures'

for (const { venue, label, bestBid, field } of [
  { venue: 'dydx', label: 'dYdX', bestBid: '80,519', field: 'Price (USD)' },
  { venue: 'orderly', label: 'Orderly', bestBid: '79,842.2', field: 'Price (USDC)' },
])
  test(`clicking a book row on ${label} puts its price into the ticket`, async ({ page }) => {
    await openMarket(page, `/${venue}/BTC?interval=1m`)
    await panel(page, 'Order book')
      .getByRole('button', { name: new RegExp(`^Bid ${bestBid} `) })
      .click()
    const price = panel(page, 'Order ticket').getByRole('textbox', { name: field })
    await expect(price).toHaveValue(bestBid.replaceAll(',', ''))
    await expect(price).toHaveAttribute('aria-invalid', 'false')
  })
