// Draws public/apple-touch-icon.png and public/favicon.ico from the mark in public/favicon.svg: node scripts/icons.mjs
// Neither can follow the light or dark theme as the SVG does, so both put the white mark on the site's dark ground.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = fileURLToPath(new URL('..', import.meta.url))
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const read = (path, pattern) => {
  const found = readFileSync(`${root}${path}`, 'utf8').match(pattern)?.[1]
  if (!found) throw new Error(`${path} has nothing that matches ${pattern}`)
  return found
}
const mark = read('public/favicon.svg', / d="([^"]+)"/)
const ground = read('src/styles.css', /:root \{[^}]*--ground: (#[0-9a-f]{6});/)

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? chrome })

/** `box` is the side of the square the icon shows, in the units of the mark, which is 28 wide and centred on 16. */
async function draw(size, box) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  const start = 16 - box / 2
  await page.setContent(`<!doctype html><style>body { margin: 0; background: ${ground} } svg { display: block }</style>
<svg width="${size}" height="${size}" viewBox="${start} ${start} ${box} ${box}"><path fill="#fff" d="${mark}"/></svg>`)
  const png = await page.screenshot({ type: 'png' })
  await page.close()
  return png
}

/** An .ico file with one picture: a 6-byte header, a 16-byte entry and the PNG itself. */
function ico(png, size) {
  const head = Buffer.alloc(22)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(1, 4)
  head.writeUInt8(size, 6)
  head.writeUInt8(size, 7)
  head.writeUInt16LE(1, 10)
  head.writeUInt16LE(24, 12)
  head.writeUInt32LE(png.length, 14)
  head.writeUInt32LE(head.length, 18)
  return Buffer.concat([head, png])
}

writeFileSync(`${root}public/apple-touch-icon.png`, await draw(180, 44))
writeFileSync(`${root}public/favicon.ico`, ico(await draw(32, 32), 32))
await browser.close()
console.log('wrote public/apple-touch-icon.png and public/favicon.ico')
