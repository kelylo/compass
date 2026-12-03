# Compass Meals

The Compass PWA at `/?p=meals` lets an approved account save a Monday–Sunday breakfast/lunch/dinner routine, assign mock restaurants, and add date-specific skip/add/change overrides. A Cloudflare Cron Trigger independently maintains today's and the next two local dates, applies the 24-hour cutoff, checks existing mock reservations, records attempts, verifies each mock result, and never automatically retries uncertain outcomes.

Routine and override state, attempts, confirmed mock reservations, notifications, and sync timestamps are stored per account in the Compass account Durable Object. The scheduled job runs at 07:00 `Africa/Algiers` time. Dashboard cards, history, and Telegram-style notification events are simulated data only; no university API, student credentials, or Telegram delivery is used.

The earlier anonymous `/api/mock-meals/*` API is retired with HTTP 410. Meal endpoints require an owner-approved account; public registration is disabled and the owner issues single-use invites for no more than five friends. Deployment must preserve the exact existing `PASSWORD_PEPPER` and configure `COMPASS_OWNER_EMAIL` as Cloudflare Worker secrets. See the root README before deploying.

The Python executor below remains a separate offline safety engine. Its client and validator protocols are extension seams, not live integrations.

## Checks

```sh
node --test test/*.test.mjs
python -m unittest discover -s meal_executor/tests -v
```

## Real integration still gated

Known observations are documented in the project request: ONOU base URL `https://gs-api.onou.dz/api`; login `POST /loginpwebetu`; reservation list `GET /meal-reservations/student`; and booking `POST /reservemeal`. The login/query/body fields reported are `uuid`, `wilaya`, `residence`, `token`; booking includes `details` with `date_reserve`, `menu_type`, and `idDepot`. These are documentation only and are not called by the app.

Before any real integration, verify how `details` is serialized, date format, token relationships and lifetime, menu and depot IDs, reservation-list schema, duplicate/partial-failure behavior, and the 24-hour cutoff. Implement the authorized integration in the local executor, not the public Worker. The current mock remains mock-only until that separate work is approved and tested.
