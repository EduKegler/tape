import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { addMissingFiles, lastRelease, oneDeployBecause } from './previous-release.ts'
import type { Rollout, SavedRelease } from './previous-release.ts'

const TAPE = 1
const FORK = 2

const saved = (
  id: number,
  day: number,
  {
    run,
    ...release
  }: Partial<Omit<SavedRelease, 'workflow_run'>> & { run?: Partial<SavedRelease['workflow_run']> } = {},
): SavedRelease => ({
  name: 'assets-mainnet',
  expired: false,
  created_at: `2026-12-${day}T07:45:00Z`,
  ...release,
  workflow_run: {
    id,
    head_branch: 'main',
    head_sha: `sha${id}`,
    repository_id: TAPE,
    head_repository_id: TAPE,
    ...run,
  },
})

describe('lastRelease', () => {
  const pick = (...releases: SavedRelease[]) => lastRelease(releases, 'assets-mainnet')?.workflow_run.id

  it('takes the newest one whatever the order', () => {
    expect(pick(saved(1, 10), saved(3, 12), saved(2, 11))).toBe(3)
  })

  it("leaves out the other network's files", () => {
    expect(pick(saved(1, 10), saved(2, 11, { name: 'assets-testnet' }))).toBe(1)
  })

  it('leaves out an expired one, and finds none when nothing else is saved', () => {
    expect(pick(saved(1, 10), saved(2, 11, { expired: true }))).toBe(1)
    expect(pick(saved(2, 11, { expired: true }))).toBeUndefined()
    expect(pick()).toBeUndefined()
  })

  it('leaves out what a pull request saved under the same name, also from a fork that calls its branch main', () => {
    expect(pick(saved(1, 10), saved(2, 11, { run: { head_branch: 'some-change' } }))).toBe(1)
    expect(pick(saved(1, 10), saved(2, 11, { run: { head_repository_id: FORK } }))).toBe(1)
  })
})

describe('addMissingFiles', () => {
  const folder = (files: Record<string, string>) => {
    const path = mkdtempSync(join(tmpdir(), 'assets-test-'))
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(join(path, file, '..'), { recursive: true })
      writeFileSync(join(path, file), text)
    }
    return path
  }

  it('adds the files the new build lacks, keeps its own, and brings no source map', () => {
    const build = folder({ 'index-new.js': 'new', 'long-same.js': 'new' })
    const previous = folder({
      'index-old.js': 'old',
      'long-same.js': 'old',
      'index-old.js.map': '{}',
      'fonts/inter-old.woff2': 'old',
    })

    expect(addMissingFiles(previous, build).sort()).toEqual(['fonts/inter-old.woff2', 'index-old.js'])
    expect(readdirSync(build).sort()).toEqual(['fonts', 'index-new.js', 'index-old.js', 'long-same.js'])
    expect(readFileSync(join(build, 'long-same.js'), 'utf8')).toBe('new')
    expect(readFileSync(join(build, 'index-old.js'), 'utf8')).toBe('old')
  })
})

describe('oneDeployBecause', () => {
  const ready: Rollout = {
    savedServer: true,
    site: 'https://tape.test',
    newFiles: 55,
    savedRun: '7',
    liveRun: '7',
  }

  it('lets the previous page go first when the site still runs it and there are files to add', () => {
    expect(oneDeployBecause(ready)).toBeNull()
  })

  it('never puts a saved release back on a site that runs another one, such as after a rollback', () => {
    expect(oneDeployBecause({ ...ready, liveRun: '6' })).toContain('the site runs 6')
    expect(oneDeployBecause({ ...ready, liveRun: undefined })).toContain('no tag')
  })

  it('needs the saved server, an address to check and a new file', () => {
    expect(oneDeployBecause({ ...ready, savedServer: false })).toContain('server')
    expect(oneDeployBecause({ ...ready, site: undefined })).toContain('VITE_SITE_URL')
    expect(oneDeployBecause({ ...ready, newFiles: 0 })).toContain('no new file')
  })
})
