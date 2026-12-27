import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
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

export const addMissingFiles = (from: string, to: string): string[] => {
  const added = readdirSync(from, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.endsWith('.map'))
    .map((entry) => join(entry.parentPath, entry.name).slice(from.length + 1))
    .filter((file) => !existsSync(join(to, file)))
  for (const file of added) {
    mkdirSync(dirname(join(to, file)), { recursive: true })
    copyFileSync(join(from, file), join(to, file))
  }
  return added
}

const gh = (...args: string[]) => execFileSync('gh', args, { encoding: 'utf8', timeout: 60_000 })

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [name = '', assets = ''] = process.argv.slice(2)
  const repo = process.env.GITHUB_REPOSITORY ?? ''
  try {
    const listed = JSON.parse(gh('api', `repos/${repo}/actions/artifacts?name=${name}&per_page=100`)) as unknown
    const release = lastRelease(z.object({ artifacts: z.array(savedRelease) }).parse(listed).artifacts, name)
    if (release) {
      const { id, head_sha } = release.workflow_run
      const saved = mkdtempSync(join(tmpdir(), 'previous-assets-'))
      gh('run', 'download', String(id), '--repo', repo, '--name', name, '--dir', saved)
      const added = addMissingFiles(saved, assets)
      console.log(added.join('\n'))
      console.log(`::notice::Added ${added.length} files of the previous release, ${head_sha} from run ${id}.`)
    } else console.log(`::notice::No saved ${name}, so this deploy goes on without the previous release's files.`)
  } catch (error) {
    const reason = String(error).replaceAll('\n', ' ')
    console.log(`::warning::This deploy goes on without the previous release's files. ${reason}`)
  }
}
