from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator, Sequence

from .models import Confirmation, Plan, Slot, SlotStatus, parse_timestamp, utc_timestamp


class ConfirmationNotFound(Exception):
    pass


class ConfirmationAlreadyUsed(Exception):
    pass


class ConfirmationExpired(Exception):
    pass


class ConfirmationMismatch(Exception):
    pass


class ActiveSubmissionLock(Exception):
    pass


class InvalidLockTransition(Exception):
    pass


class LocalStore:
    _ACTIVE_STATES = {SlotStatus.SUBMITTING.value, SlotStatus.UNCERTAIN.value, SlotStatus.BOOKED_VERIFIED.value}
    _TRANSITIONS = {
        SlotStatus.SUBMITTING.value: {
            SlotStatus.BOOKED_VERIFIED.value,
            SlotStatus.FAILED.value,
            SlotStatus.UNCERTAIN.value,
        },
        SlotStatus.UNCERTAIN.value: {
            SlotStatus.BOOKED_VERIFIED.value,
            SlotStatus.FAILED.value,
        },
    }
    _ERROR_CODES = {
        None,
        "auth_required",
        "ambiguous_submit",
        "verification_unavailable",
        "not_visible_after_submit",
        "definite_rejection",
        "not_attempted",
        "process_interrupted",
        "not_found_after_reconcile",
    }
    _EVENTS = {
        "confirmation.created",
        "submission.locked",
        "submission.verified",
        "submission.failed",
        "submission.uncertain",
        "submission.recovered",
        "authentication.failed",
    }

    def __init__(self, database_path: str | Path) -> None:
        self._connection = sqlite3.connect(str(database_path), isolation_level=None)
        self._connection.row_factory = sqlite3.Row
        self._connection.execute("PRAGMA foreign_keys = ON")
        self._connection.execute("PRAGMA busy_timeout = 5000")
        self._apply_migrations()

    def _apply_migrations(self) -> None:
        migration_dir = Path(__file__).parent / "migrations"
        current = int(self._connection.execute("PRAGMA user_version").fetchone()[0])
        for path in sorted(migration_dir.glob("[0-9][0-9][0-9][0-9]_*.sql")):
            version = int(path.name.split("_", 1)[0])
            if version <= current:
                continue
            if version != current + 1:
                raise RuntimeError("Local database migrations must be applied in order.")
            self._connection.executescript(path.read_text(encoding="utf-8"))
            current = version

    @contextmanager
    def _transaction(self) -> Iterator[sqlite3.Connection]:
        self._connection.execute("BEGIN IMMEDIATE")
        try:
            yield self._connection
        except BaseException:
            self._connection.rollback()
            raise
        else:
            self._connection.commit()

    def close(self) -> None:
        self._connection.close()

    def create_confirmation(self, confirmation: Confirmation, now: str) -> None:
        if confirmation.channel not in {"pwa", "telegram"}:
            raise ValueError("Confirmation channel must be pwa or telegram.")
        with self._transaction() as connection:
            connection.execute(
                """INSERT INTO confirmations
                   (confirmation_id, plan_id, plan_version, plan_hash, expires_at, channel, used_at)
                   VALUES (?, ?, ?, ?, ?, ?, NULL)""",
                (
                    confirmation.confirmation_id,
                    confirmation.plan_id,
                    confirmation.plan_version,
                    confirmation.plan_hash,
                    confirmation.expires_at,
                    confirmation.channel,
                ),
            )
            self._insert_log(connection, "confirmation.created", now)

    def get_confirmation(self, confirmation_id: str) -> Confirmation | None:
        row = self._connection.execute(
            "SELECT * FROM confirmations WHERE confirmation_id = ?",
            (confirmation_id,),
        ).fetchone()
        if row is None:
            return None
        return Confirmation(
            confirmation_id=row["confirmation_id"],
            plan_id=row["plan_id"],
            plan_version=row["plan_version"],
            plan_hash=row["plan_hash"],
            expires_at=row["expires_at"],
            channel=row["channel"],
            used_at=row["used_at"],
        )

    def claim_submission(
        self,
        plan: Plan,
        confirmation_id: str,
        expected_hash: str,
        now: str,
    ) -> None:
        with self._transaction() as connection:
            row = connection.execute(
                "SELECT * FROM confirmations WHERE confirmation_id = ?",
                (confirmation_id,),
            ).fetchone()
            if row is None:
                raise ConfirmationNotFound("Confirmation does not exist.")
            if row["used_at"] is not None:
                raise ConfirmationAlreadyUsed("Confirmation has already been used.")
            if row["plan_id"] != plan.plan_id or row["plan_version"] != plan.version or row["plan_hash"] != expected_hash:
                raise ConfirmationMismatch("Confirmation does not match this exact plan.")
            if parse_timestamp(row["expires_at"]) <= parse_timestamp(now):
                raise ConfirmationExpired("Confirmation has expired.")

            for slot in plan.slots:
                existing = connection.execute(
                    "SELECT state FROM submission_locks WHERE slot_key = ?",
                    (slot.key(),),
                ).fetchone()
                if existing and existing["state"] in self._ACTIVE_STATES:
                    raise ActiveSubmissionLock("An active lock already exists for a planned slot.")

            connection.execute(
                "UPDATE confirmations SET used_at = ? WHERE confirmation_id = ?",
                (now, confirmation_id),
            )
            for slot in plan.slots:
                connection.execute(
                    """INSERT INTO submission_locks
                       (slot_key, plan_id, plan_version, confirmation_id, service_date, menu_type_id, depot_id, state, updated_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                       ON CONFLICT(slot_key) DO UPDATE SET
                           plan_id = excluded.plan_id,
                           plan_version = excluded.plan_version,
                           confirmation_id = excluded.confirmation_id,
                           service_date = excluded.service_date,
                           menu_type_id = excluded.menu_type_id,
                           depot_id = excluded.depot_id,
                           state = excluded.state,
                           updated_at = excluded.updated_at""",
                    (
                        slot.key(),
                        plan.plan_id,
                        plan.version,
                        confirmation_id,
                        slot.service_date,
                        slot.menu_type_id,
                        slot.depot_id,
                        SlotStatus.SUBMITTING.value,
                        now,
                    ),
                )
            self._insert_log(connection, "submission.locked", now)

    def set_slot_status(
        self,
        plan: Plan,
        slot: Slot,
        status: SlotStatus,
        now: str,
        error_code: str | None = None,
    ) -> None:
        if error_code not in self._ERROR_CODES:
            raise ValueError("Unsupported result code.")
        with self._transaction() as connection:
            row = connection.execute(
                "SELECT state FROM submission_locks WHERE slot_key = ? AND plan_id = ? AND plan_version = ?",
                (slot.key(), plan.plan_id, plan.version),
            ).fetchone()
            if row is None or status.value not in self._TRANSITIONS.get(row["state"], set()):
                raise InvalidLockTransition("The requested submission state transition is not allowed.")
            connection.execute(
                "UPDATE submission_locks SET state = ?, updated_at = ? WHERE slot_key = ?",
                (status.value, now, slot.key()),
            )
            connection.execute(
                """INSERT INTO pending_results
                   (plan_id, plan_version, slot_key, state, error_code, created_at, synced_at)
                   VALUES (?, ?, ?, ?, ?, ?, NULL)""",
                (plan.plan_id, plan.version, slot.key(), status.value, error_code, now),
            )
            event = {
                SlotStatus.BOOKED_VERIFIED: "submission.verified",
                SlotStatus.FAILED: "submission.failed",
                SlotStatus.UNCERTAIN: "submission.uncertain",
            }[status]
            self._insert_log(connection, event, now)

    def get_lock(self, slot: Slot) -> dict[str, object] | None:
        row = self._connection.execute(
            "SELECT * FROM submission_locks WHERE slot_key = ?",
            (slot.key(),),
        ).fetchone()
        return dict(row) if row is not None else None

    def list_locks(self, states: Sequence[SlotStatus]) -> tuple[dict[str, object], ...]:
        if not states:
            return ()
        placeholders = ",".join("?" for _ in states)
        rows = self._connection.execute(
            f"SELECT * FROM submission_locks WHERE state IN ({placeholders}) ORDER BY service_date, menu_type_id, depot_id",
            tuple(state.value for state in states),
        ).fetchall()
        return tuple(dict(row) for row in rows)

    def recover_interrupted_submissions(self, now: str) -> tuple[str, ...]:
        with self._transaction() as connection:
            rows = connection.execute(
                "SELECT * FROM submission_locks WHERE state = ?",
                (SlotStatus.SUBMITTING.value,),
            ).fetchall()
            for row in rows:
                connection.execute(
                    "UPDATE submission_locks SET state = ?, updated_at = ? WHERE slot_key = ?",
                    (SlotStatus.UNCERTAIN.value, now, row["slot_key"]),
                )
                connection.execute(
                    """INSERT INTO pending_results
                       (plan_id, plan_version, slot_key, state, error_code, created_at, synced_at)
                       VALUES (?, ?, ?, ?, ?, ?, NULL)""",
                    (
                        row["plan_id"],
                        row["plan_version"],
                        row["slot_key"],
                        SlotStatus.UNCERTAIN.value,
                        "process_interrupted",
                        now,
                    ),
                )
            if rows:
                self._insert_log(connection, "submission.recovered", now)
            return tuple(row["slot_key"] for row in rows)

    def pending_results(self) -> tuple[dict[str, object], ...]:
        rows = self._connection.execute(
            "SELECT * FROM pending_results WHERE synced_at IS NULL ORDER BY id"
        ).fetchall()
        return tuple(dict(row) for row in rows)

    def log_authentication_failure(self, now: str) -> None:
        with self._transaction() as connection:
            self._insert_log(connection, "authentication.failed", now)

    def _insert_log(self, connection: sqlite3.Connection, event: str, now: str) -> None:
        if event not in self._EVENTS:
            raise ValueError("Run log accepts event names only.")
        connection.execute(
            "INSERT INTO run_log (event, occurred_at) VALUES (?, ?)",
            (event, utc_timestamp(parse_timestamp(now))),
        )
