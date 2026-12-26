import { definePlugin } from 'nitro'

/**
 * Nitro puts a one-year cache on every answer under /assets, so a browser could keep "not found" for a file that a
 * deploy has not finished putting in place.
 */
export default definePlugin(({ hooks }) => {
  hooks.hook('response', (response) => {
    if (response.status === 404) response.headers.set('cache-control', 'no-store')
  })
})
