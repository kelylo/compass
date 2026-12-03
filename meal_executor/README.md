# Compass meal reservation prototype

The existing Compass PWA now includes a meal planner at `/?p=meals`. It connects only to the same-origin `/api/mock-meals/*` routes in `worker.js`. The mock catalog uses `mock-` IDs, is isolated by an anonymous browser-generated mock session, and never contacts WebEtu, ONOU, or Telegram. It does not request or store university credentials, tokens, UUIDs, or student identifiers. There is no live-booking configuration switch.

The flow supports date, sample meal, and sample restaurant selection; restaurant-grouped previews; explicit confirmation; per-slot mock submission locks; verified mock outcomes; duplicate prevention; cancellation; upcoming/history status; and deduplicated Telegram-style mock events. Confirmation and cancellation modify only mock data stored by the existing Compass Durable Object.

The Python executor below remains a separate offline safety engine. Its client and validator protocols are extension seams, not live integrations.

## Checks

```sh
node --test test/*.test.mjs
python -m unittest discover -s meal_executor/tests -v
```

## Real integration still gated

Known observations are documented in the project request: ONOU base URL `https://gs-api.onou.dz/api`; login `POST /loginpwebetu`; reservation list `GET /meal-reservations/student`; and booking `POST /reservemeal`. The login/query/body fields reported are `uuid`, `wilaya`, `residence`, `token`; booking includes `details` with `date_reserve`, `menu_type`, and `idDepot`. These are documentation only and are not called by the app.

Before any real integration, verify how `details` is serialized, date format, token relationships and lifetime, menu and depot IDs, reservation-list schema, duplicate/partial-failure behavior, and the 24-hour cutoff. Implement the authorized integration in the local executor, not the public Worker. The current mock remains mock-only until that separate work is approved and tested.
