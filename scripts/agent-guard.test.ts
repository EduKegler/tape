import { describe, expect, it } from 'vitest'
import { refusal } from './agent-guard.ts'

describe('agent guard', () => {
  it.each([
    'pkill -f vite',
    'killall node',
    'kill $(lsof -ti :3000)',
    'kill -9 `pgrep wrangler`',
    'pgrep -f playwright | xargs kill',
    'lsof -ti :4391 | xargs -r kill -9',
    'fuser -k 3000/tcp',
    'git commit --no-verify -m "fix: x"',
    'git commit -nm "fix: x"',
    'git push --no-verify',
    'LEFTHOOK=0 git push',
    'pnpm dev',
    'VITE_NETWORK=testnet pnpm dev',
    'pnpm run dev:replay',
    'pnpm dev -- --port 3100',
    'vite dev --port 3000',
  ])('refuses %s', (command) => {
    expect(refusal(command)).not.toBeNull()
  })

  it.each([
    'kill 4242',
    'kill -TERM "$SERVER_PID"',
    'git commit -m "fix(trade): refuse a wallet that signs two ways"',
    'git commit --amend --no-edit',
    'kill "$(cat .server.pid)"',
    'pnpm exec vite dev --port 3100',
    'pnpm verify',
    'pnpm e2e',
    'git log --grep=pkill',
  ])('lets %s run', (command) => {
    expect(refusal(command)).toBeNull()
  })
})
