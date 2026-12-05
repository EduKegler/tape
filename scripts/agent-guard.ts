import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const REFUSALS: readonly (readonly [RegExp, string])[] = [
  [
    /(?:^|[\s;&|(])(?:pkill|killall|fuser\s+-k)\b/,
    'Never kill by name or pattern: your own process and other worktrees match too. Kill only a PID you captured when you started it.',
  ],
  [
    /(?:^|[\s;&|(])kill\b[^;&|]*(?:\$\((?!cat\s)|`(?!cat\s))|\|\s*xargs\s+(?:-\S+\s+)*kill\b/,
    'Never kill a PID you looked up by name, path or port. Kill only a PID you captured when you started it.',
  ],
  [
    /--no-verify\b|(?:^|[\s;&|(])git\s+commit\b[^;&|]*\s-[a-mo-zA-Z]*n|\bLEFTHOOK=0\b/,
    'Never skip the git hooks. Fix what they report.',
  ],
  [
    /(?:^|[\s;&|(])pnpm\s+(?:run\s+)?dev(?::replay)?\b|--port[\s=]3000\b/,
    'Port 3000 is the developer’s pnpm dev. `pnpm dev` always binds it. Run `pnpm exec vite dev --port 3100`, with `--config e2e/vite.config.ts` for the replay.',
  ],
]

export const refusal = (command: string): string | null =>
  REFUSALS.find(([pattern]) => pattern.test(command))?.[1] ?? null

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const event = JSON.parse(readFileSync(0, 'utf8')) as { tool_input?: { command?: unknown } }
  const command = event.tool_input?.command
  const reason = typeof command === 'string' ? refusal(command) : null
  if (reason)
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: reason,
        },
      }),
    )
}
