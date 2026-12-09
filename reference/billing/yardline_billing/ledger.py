"""Append-only hours ledger.

Rules this module enforces:

* Entries are never updated or deleted. A correction is a new entry of kind
  ``adjustment`` that points at the entry it corrects and carries deltas.
* Telematics entries with a clean quality flag are approved on write.
  Manual entries and adjustments wait for approval.
* An adjustment cannot be approved by the person who wrote it.
* Rating only ever reads the *effective* view: approved base entries with
  their approved adjustments folded in.

The database mirrors this with a trigger that rejects UPDATE and DELETE on
``hours_ledger`` (see db/schema.sql).
"""
from __future__ import annotations

from dataclasses import dataclass, field, replace
from datetime import date
from decimal import Decimal
from typing import Iterable

ZERO = Decimal("0")


class LedgerError(Exception):
    pass


@dataclass(frozen=True)
class Entry:
    id: str
    asset_id: str
    day: date
    engine_hours: Decimal
    productive_hours: Decimal
    idle_hours: Decimal
    source: str  # telematics | manual | adjustment
    author: str
    project_id: str | None = None
    cost_code: str | None = None
    contract_id: str | None = None
    adjusts: str | None = None
    reason: str = ""
    quality: str = "ok"  # ok | gap | suspect
    status: str = "pending"  # pending | approved | rejected
    approved_by: str | None = None
    evidence: tuple[str, ...] = field(default_factory=tuple)

    def __post_init__(self) -> None:
        if self.source not in {"telematics", "manual", "adjustment"}:
            raise LedgerError(f"unknown source {self.source!r}")
        if self.source == "adjustment" and not self.adjusts:
            raise LedgerError("an adjustment must reference the entry it corrects")
        if self.source != "adjustment":
            if min(self.engine_hours, self.productive_hours, self.idle_hours) < ZERO:
                raise LedgerError("base entries cannot carry negative hours")
            if self.productive_hours + self.idle_hours != self.engine_hours:
                raise LedgerError(
                    f"{self.id}: productive + idle must equal engine hours "
                    f"({self.productive_hours} + {self.idle_hours} != {self.engine_hours})"
                )


@dataclass(frozen=True)
class DayUsage:
    asset_id: str
    day: date
    engine_hours: Decimal
    productive_hours: Decimal
    idle_hours: Decimal
    project_id: str | None
    cost_code: str | None
    entry_ids: tuple[str, ...]


class Ledger:
    def __init__(self) -> None:
        self._entries: dict[str, Entry] = {}
        self._order: list[str] = []

    # -- writes -----------------------------------------------------------
    def append(self, entry: Entry) -> Entry:
        if entry.id in self._entries:
            # Idempotent replays of the same payload are accepted silently,
            # a different payload under a known id is a bug upstream.
            if self._entries[entry.id] == entry or self._same_payload(self._entries[entry.id], entry):
                return self._entries[entry.id]
            raise LedgerError(f"entry {entry.id} already exists with different content")
        if entry.adjusts and entry.adjusts not in self._entries:
            raise LedgerError(f"adjustment {entry.id} references unknown entry {entry.adjusts}")
        if entry.source == "telematics" and entry.quality == "ok":
            entry = replace(entry, status="approved", approved_by="system")
        else:
            entry = replace(entry, status="pending", approved_by=None)
        self._entries[entry.id] = entry
        self._order.append(entry.id)
        return entry

    def approve(self, entry_id: str, approver: str) -> Entry:
        e = self._get(entry_id)
        if e.status != "pending":
            raise LedgerError(f"{entry_id} is {e.status}, not pending")
        if approver == e.author:
            raise LedgerError("authors cannot approve their own entries")
        # Approval is recorded as a state transition on a copy; the original
        # payload (hours, evidence, author) is untouched.
        approved = replace(e, status="approved", approved_by=approver)
        self._entries[entry_id] = approved
        return approved

    def reject(self, entry_id: str, approver: str) -> Entry:
        e = self._get(entry_id)
        if e.status != "pending":
            raise LedgerError(f"{entry_id} is {e.status}, not pending")
        rejected = replace(e, status="rejected", approved_by=approver)
        self._entries[entry_id] = rejected
        return rejected

    # -- reads ------------------------------------------------------------
    def entries(self) -> list[Entry]:
        return [self._entries[i] for i in self._order]

    def effective(self, asset_id: str | None = None) -> list[DayUsage]:
        """Approved base entries with approved adjustments folded in."""
        base = [
            e for e in self.entries()
            if e.source != "adjustment" and e.status == "approved"
            and (asset_id is None or e.asset_id == asset_id)
        ]
        adj = [e for e in self.entries() if e.source == "adjustment" and e.status == "approved"]
        out: list[DayUsage] = []
        for b in base:
            eng, prod, idle = b.engine_hours, b.productive_hours, b.idle_hours
            ids = [b.id]
            for a in adj:
                if a.adjusts == b.id:
                    eng += a.engine_hours
                    prod += a.productive_hours
                    idle += a.idle_hours
                    ids.append(a.id)
            if min(eng, prod, idle) < ZERO:
                raise LedgerError(f"adjustments drive {b.id} below zero")
            out.append(DayUsage(b.asset_id, b.day, eng, prod, idle, b.project_id, b.cost_code, tuple(ids)))
        out.sort(key=lambda u: (u.asset_id, u.day))
        return out

    # -- helpers ----------------------------------------------------------
    def _get(self, entry_id: str) -> Entry:
        try:
            return self._entries[entry_id]
        except KeyError:
            raise LedgerError(f"unknown entry {entry_id}") from None

    @staticmethod
    def _same_payload(a: Entry, b: Entry) -> bool:
        strip = dict(status="pending", approved_by=None)
        return replace(a, **strip) == replace(b, **strip)


def sum_hours(usages: Iterable[DayUsage]) -> tuple[Decimal, Decimal, Decimal]:
    e = p = i = ZERO
    for u in usages:
        e += u.engine_hours
        p += u.productive_hours
        i += u.idle_hours
    return e, p, i
