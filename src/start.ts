import { createCsrfMiddleware, createMiddleware, createStart } from '@tanstack/react-start'
import { contentSecurityPolicy } from '#/csp'
import { NETWORK } from '#/site'
import { WALLETCONNECT_PROJECT_ID } from '#/wallet/config'

const csp = createMiddleware().server(async ({ next }) => {
  // Vite's dev client injects inline scripts without a nonce.
  const nonce = import.meta.env.DEV
    ? undefined
    : btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
  const result = await next({ context: { nonce } })
  if (nonce)
    result.response.headers.set(
      'content-security-policy',
      contentSecurityPolicy(nonce, NETWORK, Boolean(WALLETCONNECT_PROJECT_ID)),
    )
  return result
})

// TanStack Router redirects a trailing slash too, but always with a 307, which tells search engines the move is temporary.
const moved = createMiddleware().server(({ request, next }) => {
  const url = new URL(request.url)
  const { pathname } = url
  while (url.pathname.length > 1 && url.pathname.endsWith('/')) url.pathname = url.pathname.slice(0, -1)
  if (url.pathname === '/landing') url.pathname = '/'
  return url.pathname === pathname ? next() : Response.redirect(url, 308)
})

export const startInstance = createStart(() => ({
  requestMiddleware: [createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === 'serverFn' }), moved, csp],
}))
