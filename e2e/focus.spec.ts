import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { connectPanel, expect, openMarket, panel, settled, test } from './fixtures'

/** The app picks the shortcut from the page's user agent, which need not match the OS running the test. */
const shortcutOf = async (page: Page) =>
  (await page.evaluate(() => /Mac|iPhone|iPad|iPod/.test(navigator.userAgent))) ? 'Meta+k' : 'Control+k'

test('Cmd+K or Ctrl+K focuses the market search from anywhere, and a slash does not', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const shortcut = await shortcutOf(page)
  const search = page.getByRole('combobox', { name: 'Search markets' })
  await panel(page, 'Chart').click()
  await page.keyboard.press('/')
  await expect(search).not.toBeFocused()
  await page.keyboard.press(shortcut)
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('')

  const price = panel(page, 'Order ticket').getByRole('textbox', { name: 'Price (USDC)' })
  await price.focus()
  await page.keyboard.press(shortcut)
  await expect(search).toBeFocused()
})

test('the search shortcut does nothing while a dialog is open', async ({ page }) => {
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  const shortcut = await shortcutOf(page)
  await page.getByRole('banner').getByRole('button', { name: 'Connect', exact: true }).press('Enter')
  await expect(connectPanel(page)).toBeVisible()
  await page.keyboard.press('/')
  await page.keyboard.press(shortcut)
  await expect(page.getByRole('combobox', { name: 'Search markets', includeHidden: true })).not.toBeFocused()
  await expect(connectPanel(page).locator(':focus')).toHaveCount(1)
})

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

/** The tag of the nearest clipping ancestor that cuts into the focus ring, or null when the ring shows whole. */
const ringClipped = (target: Locator) =>
  target.evaluate((element) => {
    if (!element.matches(':focus-visible')) return 'not focus-visible'
    const style = getComputedStyle(element)
    const reach = Number.parseFloat(style.outlineOffset) + Number.parseFloat(style.outlineWidth)
    const box = element.getBoundingClientRect()
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const own = getComputedStyle(parent)
      const clips =
        own.overflowX !== 'visible' || own.overflowY !== 'visible' || /strict|content|paint/.test(own.contain)
      if (!clips) continue
      const edge = parent.getBoundingClientRect()
      if (
        box.left - reach < edge.left
        || box.right + reach > edge.right
        || box.top - reach < edge.top
        || box.bottom + reach > edge.bottom
      )
        return parent.tagName
    }
    return null
  })

/** Tabs until focus lands on `target`, or on a row inside it. */
async function tabUntil(page: Page, target: Locator) {
  for (let step = 0; step < 80; step += 1) {
    const there = await target.evaluate((element) => {
      const active = document.activeElement
      return element === active || (element.contains(active) && active?.matches('[data-row]') === true)
    })
    if (there) return
    await page.keyboard.press('Tab')
  }
  throw new Error('Tab never reached the target')
}

test('rows and tabs inside clipping panels show their whole focus ring', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openMarket(page, '/hyperliquid/BTC?interval=1m')
  await settled(page)
  const focused = page.locator(':focus')
  const strip = page.getByRole('navigation', { name: 'Venue' })
  const clipped: Record<string, string | null> = {}
  const targets = {
    'venue tab': strip.getByRole('link').first(),
    'interval tab': page.getByRole('radio', { name: '1m' }),
    'book row': panel(page, 'Order book').getByRole('group', { name: 'Price levels' }),
    'trade row': panel(page, 'Trades').getByRole('group', { name: 'Trade list' }),
  }
  for (const [name, target] of Object.entries(targets)) {
    await tabUntil(page, target)
    clipped[name] = await ringClipped(focused)
  }
  expect(clipped).toEqual(Object.fromEntries(Object.keys(targets).map((name) => [name, null])))
})
