from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from enum import Enum


def utc_timestamp(value: datetime) -> str:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("A timezone-aware timestamp is required.")
    return value.astimezone(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")


def parse_timestamp(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise ValueError("Stored timestamps must include a timezone.")
    return parsed.astimezone(timezone.utc)


@dataclass(frozen=True, order=True)
class Slot:
    service_date: str
    menu_type_id: str
    depot_id: str

    def __post_init__(self) -> None:
        try:
            parsed_date = date.fromisoformat(self.service_date)
        except (TypeError, ValueError) as error:
            raise ValueError("service_date must use YYYY-MM-DD.") from error
        if parsed_date.isoformat() != self.service_date:
            raise ValueError("service_date must use YYYY-MM-DD.")
        for name, value in (("menu_type_id", self.menu_type_id), ("depot_id", self.depot_id)):
            if not isinstance(value, str) or not value.strip() or len(value) > 128:
                raise ValueError(f"{name} must be a non-empty ID of at most 128 characters.")
            if any(ord(character) < 32 for character in value):
                raise ValueError(f"{name} cannot contain control characters.")

    def key(self) -> str:
        payload = json.dumps(
            [self.service_date, self.menu_type_id, self.depot_id],
            ensure_ascii=True,
            separators=(",", ":"),
        )
        return hashlib.sha256(payload.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class Plan:
    plan_id: str
    version: int
    slots: tuple[Slot, ...]

    def __post_init__(self) -> None:
        if not isinstance(self.plan_id, str) or not self.plan_id.strip() or len(self.plan_id) > 128:
            raise ValueError("plan_id must be a non-empty ID of at most 128 characters.")
        if type(self.version) is not int or self.version < 1:
            raise ValueError("version must be a positive integer.")
        slots = tuple(self.slots)
        if not slots or any(not isinstance(slot, Slot) for slot in slots):
            raise ValueError("A plan must contain at least one valid slot.")
        if len(set(slots)) != len(slots):
            raise ValueError("A plan cannot contain the same slot more than once.")
        object.__setattr__(self, "slots", slots)


class PlanStatus(str, Enum):
    PLANNED = "PLANNED"
    VALIDATED = "VALIDATED"
    AWAITING_CONFIRMATION = "AWAITING_CONFIRMATION"
    CONFIRMED = "CONFIRMED"
    SUBMITTING = "SUBMITTING"
    EXPIRED = "EXPIRED"
    CANCELLED = "CANCELLED"
    STALE = "STALE"


class SlotStatus(str, Enum):
    SUBMITTING = "SUBMITTING"
    BOOKED_VERIFIED = "BOOKED_VERIFIED"
    FAILED = "FAILED"
    UNCERTAIN = "UNCERTAIN"


@dataclass(frozen=True)
class Confirmation:
    confirmation_id: str
    plan_id: str
    plan_version: int
    plan_hash: str
    expires_at: str
    channel: str
    used_at: str | None = None


@dataclass(frozen=True)
class SlotResult:
    slot: Slot
    status: SlotStatus
    error_code: str | None = None


@dataclass(frozen=True)
class ExecutionReport:
    plan_id: str
    results: tuple[SlotResult, ...]


@dataclass(frozen=True)
class AuthSession:
    """Opaque tokens stay in memory and are excluded from representations."""

    token_values: tuple[str, ...] = field(repr=False)
    expires_at: datetime | None = None

    def __post_init__(self) -> None:
        values = tuple(self.token_values)
        if not values or any(not isinstance(value, str) or not value for value in values):
            raise ValueError("An in-memory session requires opaque token values.")
        if self.expires_at is not None:
            utc_timestamp(self.expires_at)
        object.__setattr__(self, "token_values", values)
