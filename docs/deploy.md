# Deploy

Mainnet is the Worker `tape` and testnet is `tape-testnet`. A push to `main` that passes `verify` and `e2e` runs the `deploy` job in `.github/workflows/verify.yml`, which builds each network and deploys it with Wrangler, using `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The build reads every `VITE_` variable of the GitHub environment named after the network. A changed variable reaches the site only through a deploy, so the `deploy` workflow also runs by hand for one network and builds `main` with that environment. Before a push asks for the environment's approval, a `gate` job checks that `main` still points at the pushed commit and runs `scripts/change-kind.ts` on the commits since the network's last successful deployment, so a push that is not the newest, or that adds only docs or tests since that deployment, asks for nothing. A deploy waiting for approval is cancelled by a newer one for the same network. A run by hand skips the gate. The Worker reads `POSTHOG_KEY` and `POSTHOG_HOST` from its own variables in Cloudflare, which a deploy keeps. Cloudflare's version URLs are off, so no older build has an address of its own.

A Cloudflare version serves only its own files, and a deploy reaches Cloudflare's locations one by one, so a page and its scripts can come from different versions. Each release therefore goes out in two deploys. The first is the previous release's server with the new `/assets` files next to its own. The second is the new server with the same files. Between them `scripts/wait-for-files.ts` asks the site for every new file until all of them answer 200 for two minutes. After six minutes without that the job fails and the previous page stays up. The check runs from one GitHub runner, so the two minutes stand for the locations it cannot see.

The previous release comes from the `assets-mainnet` or `assets-testnet` artifact that its own deploy saved, which GitHub keeps for 90 days at most. Each deploy is tagged with the id of the run that built its page. When there is no artifact, or the live version has another tag, such as after a rollback in Cloudflare, the new page goes out in one deploy and the log says why. Artifacts of a public repo can be downloaded, so nothing secret may be inlined in `.output/server`.

Only one release is carried. A fix that must take a script off the site needs two releases, because the first one still carries it.

## Market names

`src/market-names.json` holds the name of every market Tape shows on mainnet. The server reads it and asks the venues nothing. A market page whose name is in the file answers 200. Any other name answers 404 with `noindex`, on the same page as always, so a market newer than the file still opens in the browser and only search engines miss it. A name in the wrong letter case redirects to the right one. BTC, ETH and SOL answer 200 on every venue whatever the file says.

Run `pnpm market-names` and commit the result about once a month, and whenever a venue lists a market that search engines should find. It writes nothing when a venue does not answer, stops listing BTC, ETH or SOL, or has lost more than a tenth of its markets since the last run. If the venue really did delist that many, run `pnpm market-names --accept-smaller`.

## Build variables

The build reads these from the environment or a `.env` file. `src/env.ts`, `src/trade/env.ts` and `vite.config.ts` parse them, and a value they refuse fails the build.

| Variable | Default | What it does |
| --- | --- | --- |
| `VITE_NETWORK` | `mainnet` | `mainnet` or `testnet`. Picks the venues' hosts for market data and trading |
| `VITE_SITE_URL` | none | The site's origin, such as `https://tape.kegler.dev`. Adds the canonical link and `og:url` to the home page, each market page and the terms, the sharing picture to the home page and the market pages, and the structured data to the home page |
| `VITE_TRADE_MAINNET` | empty | Comma list of venue ids that send orders on a mainnet build, such as `hyperliquid`. Empty means the build only reads |
| `VITE_WALLETCONNECT_PROJECT_ID` | none | A [Reown](https://cloud.reown.com) project id. Adds the WalletConnect button |
| `VITE_ORDERLY_BROKER_ID` | none | Orderly broker for mainnet. Orderly trading and deposits on mainnet need it |
| `VITE_ORDERLY_BROKER_ID_TESTNET` | `demo` | Orderly broker for testnet |
| `VITE_HL_BUILDER_ADDRESS` | none | Hyperliquid builder address. Adds a builder fee to each Hyperliquid order |
| `VITE_HL_BUILDER_FEE_TENTHS_BP` | `10` | That fee in tenths of a basis point, 1 to 100 |
| `VITE_DYDX_BUILDER_ADDRESS` | none | dYdX builder address, a `dydx1` address. Adds a builder fee to each dYdX order |
| `VITE_DYDX_BUILDER_FEE_PPM` | `100` | That fee in parts per million, 1 to 10,000 |
| `VITE_LANDING_SAVE` | empty | `true` adds the "Save this frame" button to the home page. It stays off until it is clear that Binance's market data terms allow a saved picture |
| `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID` | none | With both, the build uploads source maps to PostHog error tracking and deletes them. Without them the build has no source maps |
| `POSTHOG_HOST` | US cloud for source maps | PostHog host for the source map upload |

## Worker variables

The Worker reads these at runtime, from its variables in Cloudflare.

| Variable | Default | What it does |
| --- | --- | --- |
| `POSTHOG_KEY` | none | PostHog project key. Without it `/r1` drops every analytics event and error |
| `POSTHOG_HOST` | `https://eu.i.posthog.com` | PostHog host that `/r1` forwards to |
| `VISITOR_SALT` | none | Secret that keys the daily visitor id. With it, the events of one IP and browser on one UTC day share an id, which changes at midnight. Without it every page load is its own id. Use 32 random bytes, such as `openssl rand -hex 32` |
