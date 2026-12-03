from __future__ import annotations

import unittest
from datetime import datetime, timedelta, timezone
from typing import Sequence

from meal_executor.engine import (
    AmbiguousSubmission,
    AuthenticationRequired,
    BookingEngine,
    DuplicateReservation,
    ResponseSchemaError,
    SubmissionRejected,
)
from meal_executor.models import AuthSession, Plan, Slot, SlotStatus
from meal_executor.store import (
    ActiveSubmissionLock,
    ConfirmationAlreadyUsed,
    ConfirmationExpired,
    LocalStore,
)


NOW = datetime(2026, 2, 1, 12, 0, tzinfo=timezone.utc)


class FakeValidator:
    def __init__(self) -> None:
        self.calls = 0

    def validate(self, plan: Plan, reservations: Sequence[Slot], now: datetime) -> None:
        self.calls += 1


class FakeUniversity:
    def __init__(self, store: LocalStore | None = None) -> None:
        self.store = store
        self.reservations: list[Slot] = []
        self.behaviors: dict[str, str] = {}
        self.submissions: list[tuple[str, tuple[Slot, ...]]] = []
        self.lock_states_before_submit: list[tuple[str, ...]] = []
        self.invalid_response = False
        self.fail_reads = False

    def list_reservations(self) -> Sequence[Slot]:
        if self.fail_reads:
            from meal_executor.engine import ReadUnavailable

            raise ReadUnavailable()
        if self.invalid_response:
            return ("unexpected",)  # type: ignore[return-value]
        return tuple(self.reservations)

    def submit_group(self, depot_id: str, slots: Sequence[Slot]) -> None:
        slot_tuple = tuple(slots)
        self.submissions.append((depot_id, slot_tuple))
        if self.store is not None:
            states = tuple(self.store.get_lock(slot)["state"] for slot in slots)
            self.lock_states_before_submit.append(states)
        behavior = self.behaviors.get(depot_id, "accept")
        if behavior == "reject":
            raise SubmissionRejected()
        if behavior == "ambiguous":
            raise AmbiguousSubmission()
        if behavior == "ambiguous_accept":
            self.reservations.extend(slot for slot in slots if slot not in self.reservations)
            raise AmbiguousSubmission()
        if behavior == "auth":
            raise AuthenticationRequired()
        if behavior == "accept":
            self.reservations.extend(slot for slot in slots if slot not in self.reservations)


class BookingEngineTests(unittest.TestCase):
    def setUp(self) -> None:
        self.store = LocalStore(":memory:")
        self.validator = FakeValidator()
        self.engine = BookingEngine(self.store, self.validator)

    def tearDown(self) -> None:
        self.store.close()

    @staticmethod
    def make_plan(*slots: Slot, plan_id: str = "plan-1", version: int = 1) -> Plan:
        return Plan(plan_id, version, tuple(slots))

    def confirm(self, plan: Plan):
        return self.engine.create_confirmation(plan, NOW + timedelta(minutes=5), NOW)

    def test_hash_binds_plan_version_slots_and_expiry_but_not_slot_order(self) -> None:
        first = Slot("2026-02-02", "lunch", "north")
        second = Slot("2026-02-03", "dinner", "south")
        plan = self.make_plan(first, second)
        reordered = self.make_plan(second, first)

        self.assertEqual(
            self.engine.plan_hash(plan, NOW + timedelta(minutes=5)),
            self.engine.plan_hash(reordered, NOW + timedelta(minutes=5)),
        )
        self.assertNotEqual(
            self.engine.plan_hash(plan, NOW + timedelta(minutes=5)),
            self.engine.plan_hash(self.make_plan(first, second, version=2), NOW + timedelta(minutes=5)),
        )
        self.assertNotEqual(
            self.engine.plan_hash(plan, NOW + timedelta(minutes=5)),
            self.engine.plan_hash(plan, NOW + timedelta(minutes=6)),
        )

    def test_lock_is_written_before_submit_and_success_requires_readback(self) -> None:
        slot = Slot("2026-02-02", "lunch", "north")
        plan = self.make_plan(slot)
        client = FakeUniversity(self.store)

        report = self.engine.execute(plan, self.confirm(plan).confirmation_id, client, NOW)

        self.assertEqual(report.results[0].status, SlotStatus.BOOKED_VERIFIED)
        self.assertEqual(client.lock_states_before_submit, [("SUBMITTING",)])
        self.assertEqual(self.store.get_lock(slot)["state"], SlotStatus.BOOKED_VERIFIED.value)

    def test_partial_definite_failure_does_not_hide_verified_group(self) -> None:
        rejected = Slot("2026-02-02", "lunch", "north")
        accepted = Slot("2026-02-02", "lunch", "south")
        plan = self.make_plan(rejected, accepted)
        client = FakeUniversity(self.store)
        client.behaviors["north"] = "reject"

        report = self.engine.execute(plan, self.confirm(plan).confirmation_id, client, NOW)

        by_depot = {result.slot.depot_id: result.status for result in report.results}
        self.assertEqual(by_depot, {"north": SlotStatus.FAILED, "south": SlotStatus.BOOKED_VERIFIED})
        self.assertEqual(len(client.submissions), 2)

    def test_ambiguous_submit_stays_locked_until_reconciled(self) -> None:
        slot = Slot("2026-02-02", "lunch", "north")
        plan = self.make_plan(slot)
        client = FakeUniversity(self.store)
        client.behaviors["north"] = "ambiguous"
        confirmation = self.confirm(plan)

        report = self.engine.execute(plan, confirmation.confirmation_id, client, NOW)

        self.assertEqual(report.results[0].status, SlotStatus.UNCERTAIN)
        next_confirmation = self.confirm(plan)
        with self.assertRaises(ActiveSubmissionLock):
            self.engine.execute(plan, next_confirmation.confirmation_id, client, NOW)
        self.assertEqual(len(client.submissions), 1)

        reconciled = self.engine.reconcile(plan.plan_id, client, NOW + timedelta(minutes=1))
        self.assertEqual(reconciled.results[0].status, SlotStatus.FAILED)
        client.behaviors["north"] = "accept"
        retried = self.engine.execute(
            plan,
            self.confirm(plan).confirmation_id,
            client,
            NOW + timedelta(minutes=2),
        )
        self.assertEqual(retried.results[0].status, SlotStatus.BOOKED_VERIFIED)

    def test_ambiguous_submit_accepted_remotely_reconciles_as_verified(self) -> None:
        slot = Slot("2026-02-02", "lunch", "north")
        plan = self.make_plan(slot)
        client = FakeUniversity()
        client.behaviors["north"] = "ambiguous_accept"

        report = self.engine.execute(plan, self.confirm(plan).confirmation_id, client, NOW)

        self.assertEqual(report.results[0].status, SlotStatus.UNCERTAIN)
        self.assertEqual(len(client.submissions), 1)
        reconciled = self.engine.reconcile(plan.plan_id, client, NOW + timedelta(minutes=1))
        self.assertEqual(reconciled.results[0].status, SlotStatus.BOOKED_VERIFIED)
        self.assertEqual(len(client.submissions), 1)

    def test_confirmation_expiry_and_single_use_are_enforced(self) -> None:
        slot = Slot("2026-02-02", "lunch", "north")
        plan = self.make_plan(slot)
        with self.assertRaises(ConfirmationExpired):
            self.engine.create_confirmation(plan, NOW, NOW)

        client = FakeUniversity()
        client.behaviors["north"] = "reject"
        confirmation = self.confirm(plan)
        self.engine.execute(plan, confirmation.confirmation_id, client, NOW)
        with self.assertRaises(ConfirmationAlreadyUsed):
            self.engine.execute(plan, confirmation.confirmation_id, client, NOW)

    def test_unverified_submission_is_uncertain_not_success(self) -> None:
        slot = Slot("2026-02-02", "lunch", "north")
        plan = self.make_plan(slot)
        client = FakeUniversity()
        client.behaviors["north"] = "silent"

        report = self.engine.execute(plan, self.confirm(plan).confirmation_id, client, NOW)

        self.assertEqual(report.results[0].status, SlotStatus.UNCERTAIN)
        self.assertEqual(self.store.get_lock(slot)["state"], SlotStatus.UNCERTAIN.value)

    def test_interrupted_submission_recovers_to_uncertain(self) -> None:
        slot = Slot("2026-02-02", "lunch", "north")
        plan = self.make_plan(slot)
        confirmation = self.confirm(plan)
        self.store.claim_submission(
            plan,
            confirmation.confirmation_id,
            confirmation.plan_hash,
            NOW.isoformat().replace("+00:00", "Z"),
        )

        recovered = self.engine.recover_interrupted_submissions(NOW + timedelta(minutes=1))

        self.assertEqual(recovered, (slot.key(),))
        self.assertEqual(self.store.get_lock(slot)["state"], SlotStatus.UNCERTAIN.value)

    def test_invalid_reservation_response_stops_before_submission(self) -> None:
        slot = Slot("2026-02-02", "lunch", "north")
        plan = self.make_plan(slot)
        client = FakeUniversity()
        client.invalid_response = True

        with self.assertRaises(ResponseSchemaError):
            self.engine.execute(plan, self.confirm(plan).confirmation_id, client, NOW)
        self.assertEqual(client.submissions, [])

    def test_auth_tokens_are_not_repr_or_database_fields(self) -> None:
        session = AuthSession(("sensitive-access-value",), NOW + timedelta(minutes=5))
        self.assertNotIn("sensitive-access-value", repr(session))

        table_names = ("confirmations", "submission_locks", "run_log", "pending_results")
        columns = set()
        for table in table_names:
            rows = self.store._connection.execute(f"PRAGMA table_info({table})").fetchall()
            columns.update(row["name"].lower() for row in rows)
        self.assertFalse(columns.intersection({"token", "tokens", "password", "uuid", "student_id"}))


if __name__ == "__main__":
    unittest.main()
