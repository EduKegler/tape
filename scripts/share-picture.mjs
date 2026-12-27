// Draws public/share.jpg, the picture a link to the home page or to a market shows. Run it against a built site: node scripts/share-picture.mjs <origin>
// The bars are made up. Every height comes from the seed below, so the picture holds no order book of any exchange.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const SEED = 3
const base = process.argv[2] ?? 'http://localhost:4317'
const root = fileURLToPath(new URL('..', import.meta.url))
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

/** How each ring looks: the share of it with bars, how often a place has one, their heights, and how many places in a row share one. */
const RINGS = [
  { reach: 1, filled: 0.82, low: 0.06, tall: 0.6, wide: 3 },
  { reach: 0.32, filled: 1, low: 0.26, tall: 0.5, wide: 1 },
  { reach: 1, filled: 0, low: 0, tall: 0, wide: 1 },
  { reach: 1, filled: 0.88, low: 0.1, tall: 0.56, wide: 2 },
]

function random(seed) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}

/** Each bar keeps its height for a while and then takes another one, so the rings get steps from front to back. */
function madeUpRows(frames, columns) {
  const next = random(SEED)
  const rows = new Uint8Array(frames * RINGS.length * columns)
  RINGS.forEach(({ reach, filled, low, tall, wide }, ring) => {
    let end = 0
    for (let start = 0; start < columns; start = end) {
      end = Math.min(columns, start + 1 + Math.floor(next() * wide))
      const stands = Math.abs(start / columns - 0.5) * 2 < reach && next() < filled
      const usual = low + tall * next() ** 1.3
      let height = usual
      for (let frame = 0; frame < frames; frame++) {
        if (next() < 0.08) height = usual * (0.75 + next() * 0.5)
        const from = (frame * RINGS.length + ring) * columns
        rows.fill(stands ? Math.round(height * 255) : 0, from + start, from + end)
      }
    }
  })
  return Buffer.from(rows).toString('base64')
}

const { rows, frames } = JSON.parse(readFileSync(`${root}src/landing/machine/sample.json`, 'utf8'))
const columns = Buffer.from(rows, 'base64').length / frames / RINGS.length

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? chrome,
  args: ['--use-angle=metal', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
let swapped = false
await page.route(/\/books[^/]*\.js$/, async (route) => {
  const response = await route.fetch()
  const code = await response.text()
  const bars = code.replace(rows, madeUpRows(frames, columns))
  const body = bars.replace(/trades:\[\[.*?\]\]/s, 'trades:[]')
  swapped = bars !== code && body !== bars
  await route.fulfill({ response, body })
})
await page.goto(base)
await page.locator('[data-stage="live"]').waitFor({ state: 'attached' })
if (!swapped) throw new Error('The made-up bars did not replace the recorded ones')
await page.addStyleTag({
  content:
    'body * { visibility: hidden !important } canvas[data-part="stage"] { visibility: visible !important } *::before, *::after { background: none !important }',
})
await page.evaluate(() => scrollTo(0, innerHeight * 0.6))
await page.waitForTimeout(2500)
const rings = await page.screenshot()

const logo = await page.locator('header svg path').first().getAttribute('d')
const font = readFileSync(`${root}node_modules/@fontsource-variable/inter/files/inter-latin-opsz-normal.woff2`)

const card = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await card.setContent(`<!doctype html><style>
@font-face { font-family: Inter; font-weight: 100 900; src: url(data:font/woff2;base64,${font.toString('base64')}) }
* { margin: 0 }
body { position: relative; width: 1200px; height: 630px; overflow: hidden; background: #000; color: #ecebe8; font-family: Inter }
img { position: absolute; left: -225px; top: -92px; width: 1430px }
div { position: absolute; inset: 0; background: radial-gradient(92% 86% at 6% 88%, #000e 0, #000d 52%, #0007 70%, transparent 92%) }
svg { position: absolute; left: 54px; top: 48px; height: 58px }
h1 { position: absolute; left: 46px; bottom: 40px; font-size: 150px; font-weight: 600; line-height: .95; letter-spacing: -.06em }
</style>
<img src="data:image/png;base64,${rings.toString('base64')}"><div></div>
<svg viewBox="0 0 95 32"><path fill="currentColor" d="${logo}"/></svg>
<h1>Same coin.<br>Four prices.</h1>`)
await card.evaluate(() => document.fonts.ready)
await card.screenshot({ path: `${root}public/share.jpg`, type: 'jpeg', quality: 92 })
await browser.close()
console.log('wrote public/share.jpg')
