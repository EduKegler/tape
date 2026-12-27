import { createFileRoute } from '@tanstack/react-router'
import { LLMS_TEXT } from '#/llms'
import { NETWORK } from '#/site'

export const Route = createFileRoute('/llms.txt')({
  server: {
    handlers: {
      GET: () =>
        NETWORK === 'mainnet'
          ? new Response(LLMS_TEXT, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
          : new Response(null, { status: 404 }),
    },
  },
})
