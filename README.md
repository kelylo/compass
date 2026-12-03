# Blueprint Compass

Blueprint Compass is an installable, offline-capable PWA. Deploy it as a Cloudflare Worker with Static Assets, not as a Pages-only project: `worker.js` provides account sync and `wrangler.jsonc` serves `public/` and binds the profile store.

**Live app:** [Open Blueprint Compass](https://compass.kelylo.workers.dev/?p=index&source=pwa).

## Deploy to Cloudflare

For a new deployment, install Node.js and run these commands from the repository root:

```sh
npx wrangler login
npx wrangler deploy
```

The first deploy creates the Worker and its bindings. For a completely new installation with no existing accounts, set `PASSWORD_PEPPER` to a unique random value of at least 32 characters and set `COMPASS_OWNER_EMAIL` to the owner's account email using Cloudflare Worker secrets. `npx wrangler secret put PASSWORD_PEPPER` and `npx wrangler secret put COMPASS_OWNER_EMAIL` are CLI alternatives. Keep both values out of GitHub, app code, and chat.

For an existing installation, do not set a newly generated pepper. Password verifiers depend on the exact value originally used. Inspect the secret names in Cloudflare; a saved secret value is not displayed again. If `PASSWORD_PEPPER` is absent, recover its exact original from a secure record before changing or deploying the Worker. Keep the Worker name in `wrangler.jsonc` to update this deployment.

New users can try most of the app without an account. A dismissible prompt on the first-plan and home screens offers account creation or sign-in for syncing, and can be postponed for seven days. Guest progress is stored on that device until the user signs in; creating an account transfers the guest progress, while signing into an existing account brings that account's profile to the device. Appearance settings remain local. Profile progress can be exported or imported from Settings; meal routines and reservations are account-bound and are not included in that profile backup.

Compass Meals and profile sync require an approved account. Public registration is disabled: the owner creates single-use email-bound invitations for at most five friends. Passwords are verified with a per-account salt and the Cloudflare Worker secret `PASSWORD_PEPPER`; sessions use HttpOnly cookies. There is no password recovery, so preserve the current pepper and account passwords.

## Meal routines and scheduled mock reservations

Compass Meals stores each account's weekly routine, date overrides, booking attempts, mock reservations, notifications, and sync timestamps in the account Durable Object. The Wrangler `exports` entry retains the existing SQLite `Store` namespace; it is a configuration migration, not a new database. Do not delete or rename that class. A Cloudflare Cron Trigger runs daily at 06:00 UTC (07:00 in `Africa/Algiers`) without relying on an open browser. It plans today and the next two local dates, applies the 24-hour cutoff, prevents duplicates, verifies mock bookings, and marks unfinished submissions uncertain rather than retrying them. All meal IDs, restaurants, reservations, and Telegram-style notifications are simulated; the app makes no university booking or Telegram delivery requests.

Before deploying this private configuration, set these **Worker secrets** in Cloudflare under **Workers & Pages > your Worker > Settings > Variables and Secrets**:

1. `PASSWORD_PEPPER`: inspect the existing secret without replacing it. Existing password verifiers depend on the exact original value. If it is missing, recover the original from a secure record before updating the Worker; do not generate a replacement for an installation with existing accounts.
2. `COMPASS_OWNER_EMAIL`: set this to the email address of the existing account that should own Compass and manage friend invitations. Keep the email private; do not paste secret values into chat or Git.

If the original pepper cannot be recovered, stop before deploying an authentication change. Changing it does not migrate or preserve existing passwords. The `PAWSORD_PEPPER` spelling is not read by this code; if its value was an API token or was reused elsewhere, revoke and rotate that credential separately.

## Automatic deployment

The GitHub Actions workflow runs checks on pushes to `main` and deploys when both Cloudflare deployment secrets are present. These are separate from the Worker secrets above. To set them up:

1. In Cloudflare, open the account that owns the Worker and copy its **Account ID** from the account overview. Add it to the repository as `CLOUDFLARE_ACCOUNT_ID`.
2. In Cloudflare **Manage Account > API Tokens**, create an account-scoped token with the **Edit Cloudflare Workers** permission. Add the token as `CLOUDFLARE_API_TOKEN`.
3. In GitHub, open **Settings > Secrets and variables > Actions > New repository secret** and add both values. The token is only for GitHub Actions deployment; it is not used by the app.
4. Confirm the existing Worker secrets `PASSWORD_PEPPER` and `COMPASS_OWNER_EMAIL` are correct before deploying. Do not copy either into GitHub Actions secrets.

Afterward, run **Actions > Deploy to Cloudflare > Run workflow** to deploy. Verify the Worker deployment and Cron Trigger in Cloudflare; a successful static-asset deployment alone does not prove that the daily job is active.

Do not commit API keys, passwords, or local `.dev.vars` files.

## Tests

With Node.js 22 installed, run `node --test test/*.test.mjs`. The GitHub Actions deployment workflow runs the tests and syntax checks before deploying.

## Project layout

- `public/index.html`: shared page shell; the `?p=` query selects the screen.
- `public/assets/`: CSS, JavaScript, and PWA icons.
- `public/sw.js`: offline caching; bump its cache version when changing cached assets.
- `worker.js`: same-origin sync API and static asset handling.
- `meal_automation.js`: mock-only routine planning, cutoff, verification, recovery, and notification logic.
- `wrangler.jsonc`: Cloudflare Workers deployment settings.
- `.github/workflows/deploy.yml`: deploys approved changes pushed to `main`.
- `archive/unwired-draft/`: preserved app files not included in the deployed site.

The former per-screen HTML URLs are still routed to the shared shell by the Worker. The service worker caches app files on each device; signed-in profile and meal data are stored per account in the Worker Durable Object. Settings backup covers profile progress only, not meal data.
