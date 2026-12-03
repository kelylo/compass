# Compass meal executor

This is the offline Phase 2 safety engine for the meal-booking feature. It has no university API adapter, network calls, login flow, or live booking capability. The client and plan-validation interfaces are seams for later work, not implemented integrations.

The local SQLite database stores expiring, single-use confirmations; per-slot submission locks; event names and timestamps; and pending results. It does not store passwords, access tokens, student identifiers, or request/response payloads. A submission is locked before the client is called. A booking is reported as verified only after it appears in a fresh reservation read. Ambiguous submissions stay `UNCERTAIN`; they are never automatically retried.

Run the fake-client tests from the repository root:

```sh
python -m unittest discover -s meal_executor/tests -v
```

Before adding a real adapter, confirm the university's authorization and API contract, reservation identity/schema, cutoff rules, and ambiguous/partial-failure behavior. Do not infer the unresolved 24-hour rule from this engine.
