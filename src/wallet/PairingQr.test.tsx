import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { PairingQr } from './PairingQr'

type Listener = (message: { type: string; data?: unknown }) => void

const pairing = {
  emitter: {
    on: (_event: 'message', listener: Listener) => listener({ type: 'display_uri', data: 'wc:test@2' }),
    off: (_event: 'message', _listener: Listener) => {},
  },
}

describe('pairing link copy', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says the link was copied from a live region that was there before the click', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    const screen = await render(<PairingQr connector={pairing} onBack={() => {}} />)
    const region = screen.container.querySelector('[aria-live="polite"]')
    expect(region?.textContent).toBe('')
    await screen.getByRole('button', { name: 'Copy link' }).click()
    await expect.poll(() => region?.textContent).not.toBe('')
    expect(region?.isConnected).toBe(true)
  })

  it('says it could not copy when the browser refuses', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('Denied', 'NotAllowedError'))
    const screen = await render(<PairingQr connector={pairing} onBack={() => {}} />)
    await screen.getByRole('button', { name: 'Copy link' }).click()
    await expect.element(screen.getByRole('alert')).toBeVisible()
  })
})
