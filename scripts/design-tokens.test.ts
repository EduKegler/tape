import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const declarations = (css: string, selector: string) => {
  const start = css.indexOf(`${selector} {`)
  const block = css.slice(start, css.indexOf('}', start))
  const lines = block.split('\n').map((line) => line.trim())
  return Object.fromEntries(
    lines
      .filter((line) => line.startsWith('--'))
      .map((line) => [line.slice(2, line.indexOf(':')), line.slice(line.indexOf(':') + 1, -1).trim()]),
  )
}

const designColors = () => {
  const colors = /^colors:\n((?: {2}.*\n)+)/m.exec(read('DESIGN.md'))?.[1] ?? ''
  return Object.fromEntries([...colors.matchAll(/^ {2}([\w-]+): "([^"]+)"$/gm)].map(([, name, value]) => [name, value]))
}

describe('DESIGN.md', () => {
  const css = read('src/styles.css')
  const root = declarations(css, ':root')
  const hyperliquid = declarations(css, "[data-venue='hyperliquid']")

  it('states every root color with the value src/styles.css gives it, and the venue colors as Hyperliquid', () => {
    expect(designColors()).toEqual({ ...root, venue: hyperliquid.venue, 'venue-tab': hyperliquid['venue-tab'] })
  })
})
