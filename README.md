# Blueprint Compass

Blueprint Compass is an installable, offline-capable PWA. Deploy it as one Cloudflare Worker with Static Assets and D1 using `worker/src/index.mjs` and `worker/wrangler.toml`.

**Live app:** [Open Blueprint Compass](https://compass.kelylo.workers.dev/?p=index&source=pwa).

## Deploy to Cloudflare

Create a D1 database named `compass` in Cloudflare, copy its database ID into `worker/wrangler.toml`, then run these commands from the repository root:

```sh
npx wrangler login
npx wrangler d1 migrations apply compass --remote --config worker/wrangler.toml
npx wrangler deploy --config worker/wrangler.toml
```

Set Telegram Worker secrets interactively with Wrangler; never put their values in source, shell history, or GitHub Actions:

```sh
npx wrangler secret put TELEGRAM_BOT_TOKEN --config worker/wrangler.toml
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET --config worker/wrangler.toml
```

Compass works without an account and saves progress locally. Creating an account transfers local progress; signing in to an existing account restores that account's profile. Profile sync is offline-first, while appearance remains local. Settings includes JSON backup/import and a monthly PDF report. Telegram is optional and requires the Worker secrets above.

## Phase status

Implemented in the repository: Phase 0 cleanup; Phase 1 username auth/D1 sync code; Phase 2 task scheduling and ticks; Phase 3 dashboard; Phase 6 local message templates; Phase 7 client-side monthly PDF; and a local Phase 8 focus-session page.

Still incomplete or unverified: Phase 4's requested verified book additions/status workflow; Phase 5's in-app Telegram connection panel and live webhook setup; Phase 8 focus-session sync and Telegram integration; and full end-to-end testing. The focus page is precached, but browser/platform acceptance has not been run. No D1 database ID or Telegram secrets are configured, and no deployment has been made. The Worker currently does not consume `SESSION_SECRET`; account session cookies use random tokens stored as hashes.

## Automatic deployment
*33bdb92b20848de192989f8661e6b95d*
The GitHub Actions workflow runs checks on pushes to `main` and deploys when both Cloudflare deployment secrets are present. These are separate from the Worker secrets above. To set them up:

1. In Cloudflare, open the account that owns the Worker and copy its **Account ID** from the account overview. Add it to the repository as `CLOUDFLARE_ACCOUNT_ID`.
2. In Cloudflare **Manage Account > API Tokens**, create an account-scoped token with the **Edit Cloudflare Workers** permission. Add the token as `CLOUDFLARE_API_TOKEN`.
3. In GitHub, open **Settings > Secrets and variables > Actions > New repository secret** and add both values. The token is only for GitHub Actions deployment; it is not used by the app.
4. Confirm the D1 database ID and the Worker secrets are configured in Cloudflare before deploying. Do not copy Worker secrets into GitHub Actions secrets.

Afterward, run **Actions > Deploy to Cloudflare > Run workflow** to deploy and verify the Worker deployment in Cloudflare.

Do not commit API keys, passwords, or local `.dev.vars` files.

## Tests

With Node.js 22 installed, run `node --test test/*.test.mjs`. The GitHub Actions deployment workflow runs the tests and syntax checks before deploying.

## Project layout

- `public/index.html`: shared page shell; the `?p=` query selects the screen.
- `public/assets/`: CSS, JavaScript, and PWA icons.
- `public/sw.js`: offline caching; bump its cache version when changing cached assets.
- `worker/`: D1-backed Worker API, numbered migrations, and deployment configuration.
- `local/meal-planner/`: local-only files, ignored by Git and excluded from the deployed app.
- `.github/workflows/deploy.yml`: deploys approved changes pushed to `main`.
- `archive/unwired-draft/`: preserved app files not included in the deployed site.

The `index`, `life`, `reps`, `focus`, `library`, and `settings` screens share the PWA. Account data syncs through D1 when configured; focus-session records and uploaded audio currently remain local. Uploaded audio files are never sent to the server.
