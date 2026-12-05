# Rules only a reviewer checks

Every other rule is a check: `pnpm verify`, the lefthook hooks, CI, the nightly, or `scripts/agent-guard.ts` for a coding agent. Its failure message states the rule, so it is not repeated here.

- One logical change per commit.
- A PR carries one ticket, and tickets that touch the same files share one.
- A test's expected value comes from outside the code under test.
- A comment stays only for a constraint from outside the repo. `tape/low-value-comments` catches the common misses.
- A screen follows the review list in the `tape-design` skill.

A rule here that breaks again gets a check in the same change, unless no check can tell the mistake apart.
