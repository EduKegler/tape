# Tape

Live order books from four venues on one screen, with orders signed in the browser and sent straight to the venue. [CONTRIBUTING.md](CONTRIBUTING.md) has the setup, the commands and the rules for commits, PRs, comments and docs, and they apply to agents as they do to people. Checks enforce what they can: `pnpm verify`, the git hooks, CI and `scripts/agent-guard.ts`. This file holds only what they cannot see.

## Keep it small

Find the real constraint, then make the smallest change that makes the right behavior obvious. Remove complexity that no longer earns its place, and add no machinery because it looks thorough. Measure before you optimize, and say what you measured.

## Two ways to hurt yourself

1. **Trading for real.** A mainnet build with `VITE_TRADE_MAINNET` signs real orders with real money. Trade on a testnet build.
2. **Re-recording to get green.** `pnpm fixtures` overwrites the recordings that the parser tests and `pnpm e2e` read. Re-record when a venue changed what it sends, and read the diff. A failing test is never the reason.

## Hit every surface

A change that works on the path you tried is often missing from the others. Before you call UI work done, walk this list and say which entries applied:

- **Venues.** Binance only reads. Hyperliquid, dYdX and Orderly trade, each through its own module in `packages/trade`. A trading feature needs a decision for each venue, even when the decision is that its capabilities turn it off.
- **Networks.** A testnet build trades and reads the testnets. A mainnet build reads, and trades only on the venues `VITE_TRADE_MAINNET` names. Each venue tab must say the right thing on both.
- **Entry points.** A price reaches the ticket from the book and from the trade feed, by pointer and by keyboard. A market opens from the header, the search, which `/` focuses, and the URL. A position closes from its own row and from Close all.
- **States.** Loading, live, old, reconnecting, a failed read and empty. Say what could not be read, never what was sent.
- **Reverse states.** A way in needs a way out: connect and disconnect, arm and remove a TP/SL, open and cancel an order.
- **Tabs and browsers.** Every tab shares one hub, so a change to what a tab subscribes to shows in the others.
- **Docs.** Check whether the change makes a doc wrong, and follow [the docs rules](CONTRIBUTING.md#docs) before you add text.

## Done

`pnpm verify` runs every check and the tests. Run `pnpm e2e` when a change reaches what the screen shows. A logic bug fix carries a test that fails on `main`, which `pnpm prove` shows, and a purely visual fix carries screenshots before and after and no test.

## Read on demand

- [docs/internals/overview.md](docs/internals/overview.md): how the hub, the book, decimals, the venues, trading and history work, and the replay the journeys run on. Read it before changing one of them.
- [docs/internals/glossary.md](docs/internals/glossary.md): what hub, topic, stream, frame, old data, unknown outcome and the other shared words mean. Read it when a word in the code or the screen is unclear, or before naming something new.
- [docs/internals/testing.md](docs/internals/testing.md): which layer a test goes in and where its expected value comes from. Read it before writing or asking for a test.
- [docs/internals/rules.md](docs/internals/rules.md): the rules only a reviewer can check. Read it before review.
- [docs/deploy.md](docs/deploy.md): build and Worker variables, and how a deploy runs.

## Skill Loading

Use the repository’s installed Intent. If it is unavailable, report the missing dependency instead of downloading a replacement.
Before editing files for a substantial task:
- Run `pnpm exec intent list` from the workspace root to see available local skills.
- If a listed skill matches the task, run `pnpm exec intent load <package>#<skill>` before changing files.
- Use the loaded `SKILL.md` guidance while making the change.
- Monorepos: when working across packages, run the skill check from the workspace root and prefer the local skill for the package being changed.
- Multiple matches: prefer the most specific local skill for the package or concern you are changing; load additional skills only when the task spans multiple packages or concerns.
