import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

const EVERY_MS = 10_000
const REQUEST_LIMIT_MS = 8_000
/** Cloudflare spreads a deploy location by location, and Tape's old version was seen answering a minute after one. */
const CLEAN_FOR_MS = 120_000
const GIVE_UP_AFTER_MS = 360_000

export type WaitDeps = {
  statusOf: (file: string) => Promise<number>
  log: (line: string) => void
}

/** True once every file answered 200 in every round of two minutes, false when six minutes pass without that. */
export const waitForFiles = async (files: readonly string[], { statusOf, log }: WaitDeps): Promise<boolean> => {
  const startedAt = Date.now()
  let cleanSince: number | null = null
  while (Date.now() - startedAt < GIVE_UP_AFTER_MS) {
    const askedAt = Date.now()
    const answers = await Promise.all(
      files.map(async (file) => ({ file, status: await statusOf(file).catch(() => 0) })),
    )
    const failed = answers.filter(({ status }) => status !== 200)
    const seconds = Math.round((askedAt - startedAt) / 1000)
    log(`${seconds} s: ${files.length - failed.length} of ${files.length} new files answer 200`)
    for (const { file, status } of failed) log(`  ${status || 'no answer'} ${file}`)
    cleanSince = failed.length > 0 ? null : (cleanSince ?? askedAt)
    if (cleanSince !== null && askedAt - cleanSince >= CLEAN_FOR_MS) return true
    await new Promise((resolve) => setTimeout(resolve, EVERY_MS))
  }
  return false
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [list = ''] = process.argv.slice(2)
  const files = z.array(z.string()).parse(JSON.parse(readFileSync(list, 'utf8')))
  const ready = await waitForFiles(files, {
    log: console.log,
    async statusOf(file) {
      const address = new URL(`/assets/${file}`, process.env.VITE_SITE_URL)
      return (await fetch(address, { method: 'HEAD', signal: AbortSignal.timeout(REQUEST_LIMIT_MS) })).status
    },
  })
  if (!ready) {
    console.log('::error::The new files never answered everywhere, so the previous page stays up.')
    process.exitCode = 1
  }
}
