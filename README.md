# Blueprint Compass

Blueprint Compass is an installable, offline-capable PWA. Its application shell and shared content are in `public/`; the Cloudflare Worker and deployment configuration stay at the repository root.

## Deploy to Cloudflare

Install Node.js, then run these commands from the repository root:

```sh
npx wrangler login
npx wrangler secret put APP_PIN
npx wrangler deploy
```

Keep the Worker name in `wrangler.jsonc` to update the existing deployment. `APP_PIN` is a Cloudflare secret; never add it to source control. Connect devices in Settings > Sync using the same PIN.

## Project layout

- `public/index.html`: shared page shell; the `?p=` query selects the screen.
- `public/assets/`: CSS, JavaScript, and PWA icons.
- `public/sw.js`: offline caching; bump its cache version when changing cached assets.
- `worker.js`: same-origin sync API and static asset handling.
- `wrangler.jsonc`: Cloudflare Workers deployment settings.
- `archive/unwired-draft/`: preserved app files not included in the deployed site.

The former per-screen HTML URLs are still routed to the shared shell by the Worker. Local progress stays on-device unless sync is enabled.
