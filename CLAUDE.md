@AGENTS.md

# Tape for Claude

- When the operator corrects a mistake, fix it and add a check that catches it again. Only when no check can tell the mistake apart, add it to [docs/internals/rules.md](docs/internals/rules.md).
- Look up TanStack APIs with the CLI instead of guessing: `pnpm exec tanstack search-docs "throttle" --library pacer --framework react --json`, or `pnpm exec tanstack doc <library> <path> --json`. It has no MCP server, so do not configure `@tanstack/cli mcp`.
