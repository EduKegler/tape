import { VENUE_IDS } from '@tape/core/ids'
import type { Stage } from './machine/stage'
import { midOf } from './readings'
import type { Reading } from './readings'
import { money, nameOf, pictureWords } from './words'

const WIDE = 1600
const HIGH = 900
const MINT = '#97fce4'
const BRIGHT = '#ecebe8'
const SOFT = '#b8babe'

interface Line {
  readonly words: string
  readonly left: number
  readonly base: number
  readonly font: string
  readonly color?: string
  readonly spacing?: string
}

async function share(picture: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>((resolve) => picture.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('The browser could not encode the picture')
  const file = new File([blob], 'same-coin-four-prices.png', { type: blob.type })
  // On a phone the share sheet is how a picture reaches the photos.
  if (matchMedia('(pointer: coarse)').matches && 'canShare' in navigator && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file] }).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'AbortError')) throw error
    })
    return
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5_000)
}

/** The picture people keep: the rings as they are now, the gap, the four prices and the time. */
export async function saveFrame(stage: Stage, reading: Reading, recordedAt: number): Promise<void> {
  const words = pictureWords(reading, recordedAt, Date.now())
  const picture = document.createElement('canvas')
  picture.width = WIDE
  picture.height = HIGH
  const pen = picture.getContext('2d')
  if (!pen) throw new Error('The browser has no 2D canvas')
  const rings = stage.snapshot()
  const scale = Math.max(WIDE / rings.width, HIGH / rings.height)
  const wide = rings.width * scale
  const high = rings.height * scale
  pen.drawImage(rings, (WIDE - wide) * 0.6, (HIGH - high) * 0.3, wide, high)

  const shade = pen.createLinearGradient(0, 400, 0, HIGH)
  shade.addColorStop(0, '#0000')
  shade.addColorStop(0.7, '#000e')
  pen.fillStyle = shade
  pen.fillRect(0, 400, WIDE, HIGH - 400)

  const say = ({ words: text, left, base, font, color = BRIGHT, spacing = '0px' }: Line) => {
    pen.font = `${font} 'Inter Display', sans-serif`
    pen.fillStyle = color
    pen.letterSpacing = spacing
    pen.fillText(text, left, base)
  }
  say({ words: words.apart, left: 46, base: 612, font: '600 60px', color: MINT, spacing: '-2px' })
  say({ words: words.note, left: 50, base: 650, font: '500 22px', color: SOFT })
  say({ words: 'Same coin. Four prices.', left: 44, base: 760, font: '600 112px', spacing: '-6px' })
  VENUE_IDS.forEach((venue, index) => {
    const { state, quote } = reading.venues[venue]
    const left = 50 + index * 235
    const price = state === 'live' || state === 'recorded' ? money(midOf(quote), 2) : 'No live price'
    say({ words: nameOf(venue), left, base: 818, font: '500 22px', color: venue === 'hyperliquid' ? MINT : SOFT })
    say({ words: price, left, base: 852, font: '600 26px' })
  })
  pen.textAlign = 'right'
  say({ words: 'tape.kegler.dev', left: WIDE - 48, base: 818, font: '600 24px' })
  say({ words: words.taken, left: WIDE - 48, base: 851, font: '500 21px', color: SOFT })
  await share(picture)
}
