import { describe, expect, it } from 'vitest'
import { isApple, opensSearch } from './search-shortcut'

// Real user agents of Chrome on macOS, Windows and Linux, and of Safari on an iPad.
const MAC_CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/51.0.2704.103 Safari/537.36'
const WINDOWS_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/51.0.2704.103 Safari/537.36'
const LINUX_CHROME =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/51.0.2704.103 Safari/537.36'
const IPAD_SAFARI =
  'Mozilla/5.0 (iPad; CPU OS 13_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0.3 Mobile/15E148 Safari/604.1'

const press = (key: string, held: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...held,
})

describe('the market search shortcut', () => {
  it('tells Apple devices from the rest by user agent', () => {
    expect([MAC_CHROME, IPAD_SAFARI, WINDOWS_CHROME, LINUX_CHROME].map(isApple)).toEqual([true, true, false, false])
  })

  it('opens with Cmd+K on Apple and Ctrl+K elsewhere', () => {
    expect(opensSearch(press('k', { metaKey: true }), true)).toBe(true)
    expect(opensSearch(press('K', { metaKey: true }), true)).toBe(true)
    expect(opensSearch(press('k', { ctrlKey: true }), false)).toBe(true)
  })

  it('leaves Ctrl+K to macOS and Cmd+K to the others', () => {
    expect(opensSearch(press('k', { ctrlKey: true }), true)).toBe(false)
    expect(opensSearch(press('k', { metaKey: true }), false)).toBe(false)
  })

  it('ignores a slash, a bare k and K with another modifier', () => {
    for (const apple of [true, false]) {
      const modifier = apple ? { metaKey: true } : { ctrlKey: true }
      expect(opensSearch(press('/'), apple)).toBe(false)
      expect(opensSearch(press('k'), apple)).toBe(false)
      expect(opensSearch(press('K', { ...modifier, shiftKey: true }), apple)).toBe(false)
      expect(opensSearch(press('k', { ...modifier, altKey: true }), apple)).toBe(false)
    }
  })
})
