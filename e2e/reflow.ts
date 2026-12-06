import type { Locator, Page } from '@playwright/test'
import { expect } from './fixtures'

/** A 1280×1024 screen at 400 % zoom, the window WCAG 2.2 Understanding 1.4.10 measures reflow in. */
export const ZOOMED_IN = { width: 320, height: 256 }

/** The spacing WCAG 2.2 Understanding 1.4.12 says a reader may set, as its test bookmarklet sets it. */
const TEXT_SPACING = [
  '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important }',
  'p { margin-bottom: 2em !important }',
].join('\n')

export async function spaceText(page: Page) {
  await page.addStyleTag({ content: TEXT_SPACING })
  await expect(page.locator('body')).toHaveCSS('letter-spacing', /px$/)
}

/** How far the page scrolls sideways, in CSS px. */
export const sideways = (page: Page) =>
  page.evaluate(() => (document.scrollingElement?.scrollWidth ?? 0) - document.documentElement.clientWidth)

/** Which edges of the window `box` crosses. */
export const crossedEdges = (box: Locator) =>
  box.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return {
      left: rect.left < 0,
      right: rect.right > innerWidth,
      top: rect.top < 0,
      bottom: rect.bottom > innerHeight,
    }
  })

export const INSIDE = { left: false, right: false, top: false, bottom: false }

/**
 * Text under `root` that an `overflow: hidden` ancestor cuts ("clipped") or hides whole ("hidden"), and text
 * that overlaps other text. Screen-reader-only text and aria-hidden marks are left out. Once an ancestor scrolls
 * on an axis, the text is reachable on that axis, so clipping further out on it is not reported.
 */
export const cutText = (root: Locator) =>
  root.evaluate((top) => {
    const found: string[] = []
    const pieces: { text: string; rect: DOMRect }[] = []
    const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim() ?? ''
      const holder = node.parentElement
      if (!text || !holder || holder.closest('.sr-only, [aria-hidden="true"]')) continue
      if (!holder.checkVisibility({ visibilityProperty: true })) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const rect = range.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      let scrollsAcross = false
      let scrollsDown = false
      for (let ancestor: Element | null = holder; ancestor; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor)
        const frame = ancestor.getBoundingClientRect()
        const cutAcross =
          !scrollsAcross
          && /hidden|clip/.test(style.overflowX)
          && (rect.left < frame.left - 0.5 || rect.right > frame.right + 0.5)
        const cutDown =
          !scrollsDown
          && /hidden|clip/.test(style.overflowY)
          && (rect.top < frame.top - 0.5 || rect.bottom > frame.bottom + 0.5)
        scrollsAcross ||= /auto|scroll/.test(style.overflowX)
        scrollsDown ||= /auto|scroll/.test(style.overflowY)
        if (!cutAcross && !cutDown) continue
        const whole =
          rect.right <= frame.left || rect.left >= frame.right || rect.bottom <= frame.top || rect.top >= frame.bottom
        found.push(`${whole ? 'hidden' : 'clipped'}: ${text}`)
        break
      }
      pieces.push({ text, rect })
    }
    for (const [index, piece] of pieces.entries())
      for (const other of pieces.slice(index + 1)) {
        const across = Math.min(piece.rect.right, other.rect.right) - Math.max(piece.rect.left, other.rect.left)
        const down = Math.min(piece.rect.bottom, other.rect.bottom) - Math.max(piece.rect.top, other.rect.top)
        if (across > 1 && down > 1) found.push(`overlaps: ${piece.text} / ${other.text}`)
      }
    return found
  })

/** Whether an `overflow: hidden` ancestor cuts `target`, which no scrolling then brings into view. */
export const boxCut = (target: Locator) =>
  target.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    let scrollsAcross = false
    let scrollsDown = false
    for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor)
      const frame = ancestor.getBoundingClientRect()
      if (
        !scrollsAcross
        && /hidden|clip/.test(style.overflowX)
        && (rect.left < frame.left - 0.5 || rect.right > frame.right + 0.5)
      )
        return true
      if (
        !scrollsDown
        && /hidden|clip/.test(style.overflowY)
        && (rect.top < frame.top - 0.5 || rect.bottom > frame.bottom + 0.5)
      )
        return true
      scrollsAcross ||= /auto|scroll/.test(style.overflowX)
      scrollsDown ||= /auto|scroll/.test(style.overflowY)
    }
    return false
  })
