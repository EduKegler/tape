import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { readFundedKey } from '../.claude/skills/verify-tape/scripts/funded-key.mjs'

const root = new URL('..', import.meta.url).pathname
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
  cwd: root,
  encoding: 'utf8',
})
  .split('\0')
  .filter(Boolean)

const prose = /\.(?:md|mdx|markdown|txt|rst|adoc|org|pdf|docx?)$/i
const proseAllowed = [
  /^(?:README|CLAUDE|AGENTS|PRODUCT|DESIGN|CONTRIBUTING|SECURITY)\.md$/,
  /^packages\/[^/]+\/README\.md$/,
  /^docs\/(?:deploy|history-csv)\.md$/,
  /^docs\/internals\/(?:overview|glossary|testing|rules)\.md$/,
  /^\.github\/pull_request_template\.md$/,
  /^\.claude\/skills\//,
  /^\.impeccable\/.+\.md$/,
]
const docsAllowed = /\.(?:png|jpe?g|webp|gif|svg)$/i

const problems = files.filter((file) =>
  prose.test(file)
    ? !proseAllowed.some((allowed) => allowed.test(file))
    : file.startsWith('docs/') && !docsAllowed.test(file),
)

const fundedKey = (() => {
  try {
    return readFundedKey({ network: 'testnet', watch: false }).slice(2)
  } catch {
    return null
  }
})()
const leaks = fundedKey
  ? files.filter((file) => {
      try {
        return readFileSync(new URL(file, new URL('..', import.meta.url)), 'latin1')
          .toLowerCase()
          .includes(fundedKey)
      } catch {
        return false
      }
    })
  : []
if (leaks.length > 0) {
  console.error(leaks.map((file) => `${file}: holds the funded testnet key, VERIFY_TAPE_KEY`).join('\n'))
  process.exit(1)
}

if (problems.length > 0) {
  console.error(problems.map((file) => `${file}: this repo is public`).join('\n'))
  console.error(
    'Research, competitor notes and decision logs stay out of it. What the public reads goes in README.md, CONTRIBUTING.md, SECURITY.md or docs/.',
  )
  process.exit(1)
}
console.log(`public files ok: ${files.length}`)
