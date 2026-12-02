# Blueprint Compass

Blueprint Compass is an installable, offline-capable PWA. Its application shell and shared content are in `public/`; the Cloudflare Worker and deployment configuration stay at the repository root.

## Deploy to Cloudflare

For the first deployment, install Node.js and run these commands from the repository root:

```sh
npx wrangler login
npx wrangler secret put PASSWORD_PEPPER
npx wrangler deploy
```

Keep the Worker name in `wrangler.jsonc` to update the existing deployment. When prompted, use a unique random secret of at least 32 characters for `PASSWORD_PEPPER`; keep it in Cloudflare and never in GitHub or app code. Do not change it after users create accounts: existing passwords depend on it.

Students create separate accounts in Settings with an email and password; email verification is not required. The server combines a unique per-account salt with the Cloudflare-only pepper to verify passwords, and an HttpOnly session cookie connects the account across browsers. The pepper keeps a database-only leak from being enough to test password guesses, but this is a simpler free-tier approach and is less resilient if both the database and Cloudflare secret are compromised. There is no password recovery yet, so users should save their password in a password manager.

## Automatic deployment

The GitHub Actions workflow deploys on pushes to `main`. Add these repository secrets under Settings > Secrets and variables > Actions:

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token with permission to deploy Workers.
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID that owns the Worker.

Do not commit API keys, passwords, or local `.dev.vars` files.

## Tests

With Node.js 22 installed, run `node --test test/*.test.mjs`. The GitHub Actions deployment workflow runs the tests and syntax checks before deploying.

## Project layout

- `public/index.html`: shared page shell; the `?p=` query selects the screen.
- `public/assets/`: CSS, JavaScript, and PWA icons.
- `public/sw.js`: offline caching; bump its cache version when changing cached assets.
- `worker.js`: same-origin sync API and static asset handling.
- `wrangler.jsonc`: Cloudflare Workers deployment settings.
- `.github/workflows/deploy.yml`: deploys approved changes pushed to `main`.
- `archive/unwired-draft/`: preserved app files not included in the deployed site.

The former per-screen HTML URLs are still routed to the shared shell by the Worker. Progress remains local until a user signs in; signed-in profiles sync across devices. The app does not provide data export.
