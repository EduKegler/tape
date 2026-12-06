import AxeBuilder from '@axe-core/playwright'
import { expect, openMarket, panel, settled, test } from './fixtures'

test('the ticket has no target under 24 px', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const ticket = panel(page, 'Order ticket')
  await expect(ticket.getByRole('button', { name: /^Bid / })).toBeVisible()
  await settled(page)
  const { violations } = await new AxeBuilder({ page })
    .include('form:has(fieldset)')
    .withRules(['target-size'])
    .analyze()
  expect(violations).toEqual([])
})
