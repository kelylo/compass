from __future__ import annotations

import hashlib
import json
import secrets
from collections import defaultdict
from collections.abc import Sequence
from datetime import datetime
from typing import Protocol

from .models import (
    Confirmation,
    ExecutionReport,
    Plan,
    Slot,
    SlotResult,
    SlotStatus,
    parse_timestamp,
    utc_timestamp,
)
from .store import (
    ActiveSubmissionLock,
    ConfirmationAlreadyUsed,
    ConfirmationExpired,
    ConfirmationMismatch,
    ConfirmationNotFound,
    LocalStore,
)


class BookingError(Exception):
    pass


class AuthenticationRequired(BookingError):
    pass


class ReadUnavailable(BookingError):
    pass


class ResponseSchemaError(BookingError):
    pass


class AmbiguousSubmission(BookingError):
    pass


class DuplicateReservation(BookingError):
    pass


class PolicyViolation(BookingError):
    pass


class SubmissionRejected(BookingError):
    def __init__(self) -> None:
        super().__init__("The booking service definitively rejected this submission.")


class BookingClient(Protocol):
    def list_reservations(self) -> Sequence[Slot]:
        ...

    def submit_group(self, depot_id: str, slots: Sequence[Slot]) -> None:
        ...


class PlanValidator(Protocol):
    def validate(self, plan: Plan, reservations: Sequence[Slot], now: datetime) -> None:
        ...


class BookingEngine:
    def __init__(self, store: LocalStore, validator: PlanValidator) -> None:
        self._store = store
        self._validator = validator

    @staticmethod
    def plan_hash(plan: Plan, expires_at: datetime) -> str:
        payload = {
            "plan_id": plan.plan_id,
            "plan_version": plan.version,
            "expires_at": utc_timestamp(expires_at),
            "slots": [
                {
                    "service_date": slot.service_date,
                    "menu_type_id": slot.menu_type_id,
                    "depot_id": slot.depot_id,
                }
                for slot in sorted(plan.slots)
            ],
        }
        canonical = json.dumps(payload, ensure_ascii=True, sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    def create_confirmation(
        self,
        plan: Plan,
        expires_at: datetime,
        now: datetime,
        channel: str = "pwa",
    ) -> Confirmation:
        now_value = utc_timestamp(now)
        expires_value = utc_timestamp(expires_at)
        if parse_timestamp(expires_value) <= parse_timestamp(now_value):
            raise ConfirmationExpired("Confirmation expiry must be in the future.")
        if channel not in {"pwa", "telegram"}:
            raise ValueError("Confirmation channel must be pwa or telegram.")
        confirmation = Confirmation(
            confirmation_id=secrets.token_urlsafe(24),
            plan_id=plan.plan_id,
            plan_version=plan.version,
            plan_hash=self.plan_hash(plan, expires_at),
            expires_at=expires_value,
            channel=channel,
        )
        self._store.create_confirmation(confirmation, now_value)
        return confirmation

    def execute(
        self,
        plan: Plan,
        confirmation_id: str,
        client: BookingClient,
        now: datetime,
    ) -> ExecutionReport:
        now_value = utc_timestamp(now)
        confirmation = self._store.get_confirmation(confirmation_id)
        if confirmation is None:
            raise ConfirmationNotFound("Confirmation does not exist.")
        if (
            confirmation.plan_id != plan.plan_id
            or confirmation.plan_version != plan.version
            or confirmation.plan_hash != self.plan_hash(plan, parse_timestamp(confirmation.expires_at))
        ):
            raise ConfirmationMismatch("Confirmation does not match this exact plan.")
        if parse_timestamp(confirmation.expires_at) <= parse_timestamp(now_value):
            raise ConfirmationExpired("Confirmation has expired.")

        reservations = self._read_reservations(client, now_value)
        self._validator.validate(plan, reservations, now)
        if set(plan.slots).intersection(reservations):
            raise DuplicateReservation("A planned slot is already present in current reservations.")

        self._store.claim_submission(plan, confirmation_id, confirmation.plan_hash, now_value)
        grouped: dict[str, list[Slot]] = defaultdict(list)
        for slot in sorted(plan.slots):
            grouped[slot.depot_id].append(slot)
        groups = [(depot_id, tuple(slots)) for depot_id, slots in sorted(grouped.items())]
        results: dict[Slot, SlotResult] = {}

        for index, (depot_id, slots) in enumerate(groups):
            later_slots = tuple(slot for _, group in groups[index + 1 :] for slot in group)
            try:
                client.submit_group(depot_id, slots)
            except SubmissionRejected:
                for slot in slots:
                    results[slot] = self._record(plan, slot, SlotStatus.FAILED, now_value, "definite_rejection")
                continue
            except AuthenticationRequired:
                self._store.log_authentication_failure(now_value)
                self._mark_uncertain(plan, slots, now_value, "auth_required", results)
                self._mark_not_attempted(plan, later_slots, now_value, results)
                break
            except (AmbiguousSubmission, ReadUnavailable):
                self._mark_uncertain(plan, slots, now_value, "ambiguous_submit", results)
                self._mark_not_attempted(plan, later_slots, now_value, results)
                break

            try:
                refreshed = self._read_reservations(client, now_value)
            except (AuthenticationRequired, ReadUnavailable, ResponseSchemaError):
                self._mark_uncertain(plan, slots, now_value, "verification_unavailable", results)
                self._mark_not_attempted(plan, later_slots, now_value, results)
                break

            for slot in slots:
                if slot in refreshed:
                    results[slot] = self._record(plan, slot, SlotStatus.BOOKED_VERIFIED, now_value)
                else:
                    results[slot] = self._record(
                        plan,
                        slot,
                        SlotStatus.UNCERTAIN,
                        now_value,
                        "not_visible_after_submit",
                    )

        return ExecutionReport(plan.plan_id, tuple(results[slot] for slot in plan.slots))

    def reconcile(self, plan_id: str, client: BookingClient, now: datetime) -> ExecutionReport:
        now_value = utc_timestamp(now)
        locks = tuple(
            row
            for row in self._store.list_locks((SlotStatus.UNCERTAIN,))
            if row["plan_id"] == plan_id
        )
        if not locks:
            return ExecutionReport(plan_id, ())
        reservations = self._read_reservations(client, now_value)
        results: list[SlotResult] = []
        for row in locks:
            slot = Slot(row["service_date"], row["menu_type_id"], row["depot_id"])
            plan = Plan(row["plan_id"], int(row["plan_version"]), (slot,))
            if slot in reservations:
                results.append(self._record(plan, slot, SlotStatus.BOOKED_VERIFIED, now_value))
            else:
                results.append(
                    self._record(plan, slot, SlotStatus.FAILED, now_value, "not_found_after_reconcile")
                )
        return ExecutionReport(plan_id, tuple(results))

    def recover_interrupted_submissions(self, now: datetime) -> tuple[str, ...]:
        return self._store.recover_interrupted_submissions(utc_timestamp(now))

    def _read_reservations(self, client: BookingClient, now: str) -> tuple[Slot, ...]:
        try:
            reservations = client.list_reservations()
        except AuthenticationRequired:
            self._store.log_authentication_failure(now)
            raise
        except ReadUnavailable:
            raise
        if not isinstance(reservations, Sequence) or isinstance(reservations, (str, bytes)):
            raise ResponseSchemaError("Reservation response must be a sequence.")
        if any(not isinstance(slot, Slot) for slot in reservations):
            raise ResponseSchemaError("Reservation response contains an invalid slot.")
        return tuple(reservations)

    def _mark_uncertain(
        self,
        plan: Plan,
        slots: Sequence[Slot],
        now: str,
        error_code: str,
        results: dict[Slot, SlotResult],
    ) -> None:
        for slot in slots:
            results[slot] = self._record(plan, slot, SlotStatus.UNCERTAIN, now, error_code)

    def _mark_not_attempted(
        self,
        plan: Plan,
        slots: Sequence[Slot],
        now: str,
        results: dict[Slot, SlotResult],
    ) -> None:
        for slot in slots:
            results[slot] = self._record(plan, slot, SlotStatus.FAILED, now, "not_attempted")

    def _record(
        self,
        plan: Plan,
        slot: Slot,
        status: SlotStatus,
        now: str,
        error_code: str | None = None,
    ) -> SlotResult:
        self._store.set_slot_status(plan, slot, status, now, error_code)
        return SlotResult(slot, status, error_code)
