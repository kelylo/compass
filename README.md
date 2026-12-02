# Blueprint Compass

Blueprint Compass is an installable, offline-capable PWA. Deploy it as a Cloudflare Worker with Static Assets, not as a Pages-only project: `worker.js` provides account sync and `wrangler.jsonc` serves `public/` and binds the profile store.

## Deploy to Cloudflare

For the first deployment, install Node.js and run these commands from the repository root:

```sh
npx wrangler login
npx wrangler deploy
npx wrangler secret put PASSWORD_PEPPER
```

The first deploy creates the Worker and its bindings; setting the secret afterward creates a new deployment with account authentication enabled. Keep the Worker name in `wrangler.jsonc` to update this deployment. When prompted for `PASSWORD_PEPPER`, use a unique random secret of at least 32 characters; keep it in Cloudflare and never in GitHub or app code. Do not change it after users create accounts: existing passwords depend on it.

New users can try the app without an account. A dismissible prompt on the first-plan and home screens offers account creation or sign-in for syncing, and can be postponed for seven days. Guest progress is stored on that device until the user signs in; creating an account transfers the guest progress, while signing into an existing account brings that account's profile to the device. Appearance settings remain local. There is no data export.

Students create separate accounts in Settings with an email and password; email verification is not required. The server combines a unique per-account salt with the Cloudflare-only pepper to verify passwords, and an HttpOnly session cookie connects the account across browsers. The pepper keeps a database-only leak from being enough to test password guesses, but this is a simpler free-tier approach and is less resilient if both the database and Cloudflare secret are compromised. There is no password recovery yet, so users should save their password in a password manager.

## Automatic deployment

The GitHub Actions workflow runs checks on pushes to `main` and deploys when both Cloudflare GitHub secrets are present. To set them up:

1. In Cloudflare, open the account that owns the Worker and copy its **Account ID** from the account overview. Add it to the repository as `CLOUDFLARE_ACCOUNT_ID`.
2. In Cloudflare **Manage Account > API Tokens**, create an account-scoped token with the **Edit Cloudflare Workers** permission. Add the token as `CLOUDFLARE_API_TOKEN`.
3. In GitHub, open **Settings > Secrets and variables > Actions > New repository secret** and add both values. The token is only for GitHub Actions deployment; it is not used by the app.
4. Set `PASSWORD_PEPPER` as a secret on the Cloudflare Worker itself (see above). Generate a random value of at least 32 characters with a password manager. Never put it in GitHub, app code, or chat.

Afterward, run **Actions > Deploy to Cloudflare > Run workflow** to deploy. The Worker secret must be set before users can create accounts.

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

The former per-screen HTML URLs are still routed to the shared shell by the Worker. The service worker caches app files on each device; signed-in profile data syncs across devices through the Worker. The app does not provide data export.
