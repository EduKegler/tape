import type { Page } from '@playwright/test'

export type Measured = { readonly text: string; readonly ratio: number }

/**
 * Resolves once `count` elements matching `selector` start the wash, with the WCAG 2.2 contrast of every visible text
 * inside them, measured with the wash held at its first keyframe, its strongest tint.
 */
export const washedText = (page: Page, selector: string, count = 1) =>
  page.evaluate(
    ({ washSelector, washes }) =>
      new Promise<Measured[]>((resolve) => {
        const canvas = new OffscreenCanvas(1, 1)
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('no 2d canvas')
        const paint = (colors: readonly string[]) => {
          context.clearRect(0, 0, 1, 1)
          for (const color of colors) {
            context.fillStyle = color
            context.fillRect(0, 0, 1, 1)
          }
          return [...context.getImageData(0, 0, 1, 1).data]
        }
        const channel = (value = 0) => {
          const unit = value / 255
          return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4
        }
        const luminance = ([red, green, blue]: number[]) =>
          0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue)
        const ratioOf = (front: number, back: number) => (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05)
        // WebAIM's published 4.54 for #767676 on white, so a wrong formula fails before it measures anything.
        if (Math.abs(ratioOf(luminance(paint(['#767676'])), luminance(paint(['#ffffff']))) - 4.54) > 0.005)
          throw new Error('the contrast formula is off')
        const backgrounds = (element: Element) => {
          const chain: string[] = []
          for (let node: Element | null = element; node; node = node.parentElement)
            chain.unshift(getComputedStyle(node).backgroundColor)
          return chain
        }
        const measured: Measured[] = []
        let caught = 0
        const onStart = (event: AnimationEvent) => {
          const washed = event.target
          if (!event.animationName.startsWith('wash') || !(washed instanceof Element) || !washed.matches(washSelector))
            return
          for (const animation of washed.getAnimations()) {
            animation.pause()
            animation.currentTime = 0
          }
          for (const element of [washed, ...washed.querySelectorAll('*')]) {
            const own = [...element.childNodes]
              .filter((node) => node.nodeType === Node.TEXT_NODE)
              .map((node) => node.textContent?.trim() ?? '')
              .join(' ')
              .trim()
            if (!own || element.getBoundingClientRect().width <= 1 || !element.checkVisibility()) continue
            const below = backgrounds(element)
            const ratio = ratioOf(
              luminance(paint([...below, getComputedStyle(element).color])),
              luminance(paint(below)),
            )
            measured.push({ text: own, ratio: Math.round(ratio * 100) / 100 })
          }
          caught += 1
          if (caught < washes) return
          document.removeEventListener('animationstart', onStart, true)
          resolve(measured)
        }
        document.addEventListener('animationstart', onStart, true)
      }),
    { washSelector: selector, washes: count },
  )
