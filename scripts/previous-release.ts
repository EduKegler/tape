import { execFileSync } from 'node:child_process'
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

const savedRelease = z.object({
  name: z.string(),
  expired: z.boolean(),
  created_at: z.string(),
  workflow_run: z.object({
    id: z.number(),
    head_branch: z.string().nullable(),
    head_sha: z.string(),
    repository_id: z.number(),
    head_repository_id: z.number(),
  }),
})

export type SavedRelease = z.infer<typeof savedRelease>

/** GitHub lists the artifacts of a fork's pull request next to ours, and a fork can call its branch main too. */
const isOurs = ({ workflow_run: run }: SavedRelease) =>
  run.head_branch === 'main' && run.head_repository_id === run.repository_id

export const lastRelease = (saved: readonly SavedRelease[], name: string): SavedRelease | undefined =>
  saved
    .filter((release) => release.name === name && !release.expired && isOurs(release))
    .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at))[0]

export const missingFiles = (from: string, to: string): string[] =>
  readdirSync(from, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.endsWith('.map'))
    .map((entry) => relative(from, join(entry.parentPath, entry.name)))
    .filter((file) => !existsSync(join(to, file)))

export const addMissingFiles = (from: string, to: string): string[] => {
  const added = missingFiles(from, to)
  for (const file of added) {
    mkdirSync(dirname(join(to, file)), { recursive: true })
    copyFileSync(join(from, file), join(to, file))
  }
  return added
}

const deployed = z.object({ versions: z.array(z.object({ version_id: z.string() })) })
const version = z.object({ annotations: z.object({ 'workers/tag': z.string().optional() }).optional() })

export type Rollout = {
  readonly savedServer: boolean
  readonly site: string | undefined
  readonly newFiles: number
  readonly savedRun: string
  readonly liveRun: string | undefined
}

/** Why the previous page cannot go out first with the new files, or null when it can. */
export const oneDeployBecause = ({ savedServer, site, newFiles, savedRun, liveRun }: Rollout): string | null => {
  if (!savedServer) return 'the saved release has no server code'
  if (!site) return 'VITE_SITE_URL is not set, so nothing can check the files'
  if (newFiles === 0) return 'this build has no new file'
  if (liveRun !== savedRun)
    return `the site runs ${liveRun ?? 'a version with no tag'} and the saved release is ${savedRun}`
  return null
}

const run = (command: string, ...args: string[]) =>
  execFileSync(command, args, { encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'inherit'] })

const readLiveRun = (config: string): string | undefined => {
  const wrangler = (...args: string[]) =>
    JSON.parse(run('pnpm', 'exec', 'wrangler', ...args, '--config', config, '--json')) as unknown
  const [only, ...others] = deployed.parse(wrangler('deployments', 'status')).versions
  if (!only || others.length > 0) return undefined
  return version.parse(wrangler('versions', 'view', only.version_id)).annotations?.['workers/tag']
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [name = '', build = '', previous = ''] = process.argv.slice(2)
  const repo = process.env.GITHUB_REPOSITORY ?? ''
  const site = process.env.VITE_SITE_URL
  try {
    const listed = JSON.parse(run('gh', 'api', `repos/${repo}/actions/artifacts?name=${name}&per_page=100`)) as unknown
    const release = lastRelease(z.object({ artifacts: z.array(savedRelease) }).parse(listed).artifacts, name)
    if (release) {
      const { id, head_sha } = release.workflow_run
      const savedRun = String(id)
      run('gh', 'run', 'download', savedRun, '--repo', repo, '--name', name, '--dir', previous)
      const savedServer = existsSync(join(previous, 'server'))
      const savedAssets = savedServer ? join(previous, 'assets') : previous
      const assets = join(build, 'public/assets')
      const newFiles = missingFiles(assets, savedAssets)
      const added = addMissingFiles(savedAssets, assets)
      console.log(added.join('\n'))
      console.log(`::notice::Added ${added.length} files of the previous release, ${head_sha} from run ${savedRun}.`)

      const liveRun = readLiveRun(join(build, 'server/wrangler.json'))
      const reason = oneDeployBecause({ savedServer, site, newFiles: newFiles.length, savedRun, liveRun })
      if (reason === null) {
        cpSync(join(build, 'public'), join(previous, 'public'), { recursive: true })
        writeFileSync(join(previous, 'new-files.json'), JSON.stringify(newFiles))
        appendFileSync(process.env.GITHUB_OUTPUT ?? '', `run=${savedRun}\n`)
      } else console.log(`::notice::The new page goes out in one deploy, because ${reason}.`)
    } else console.log(`::notice::No saved ${name}, so this deploy goes on without the previous release.`)
  } catch (error) {
    const reason = String(error).replaceAll('\n', ' ')
    console.log(`::warning::This deploy goes on in one step, because the previous release could not be read. ${reason}`)
  }
}
