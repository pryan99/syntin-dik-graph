"""Audit trail helpers for DIK provenance and change tracking."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Iterable, List, Sequence


@dataclass
class AuditRecord:
    """Audit record capturing subject, action, and metadata."""

    subject: str
    action: str
    metadata: dict
    actor: str = "system"
    timestamp: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


class AuditLog:
    """In-memory audit log useful for tests and development."""

    def __init__(self):
        self._records: List[AuditRecord] = []

    def append(self, record: AuditRecord) -> None:
        self._records.append(record)

    def for_subject(self, subject: str) -> Sequence[AuditRecord]:
        return tuple(record for record in self._records if record.subject == subject)

    def __iter__(self) -> Iterable[AuditRecord]:
        return iter(tuple(self._records))


_GLOBAL_AUDIT_LOG = AuditLog()


def get_global_audit_log() -> AuditLog:
    """Return the singleton in-memory audit log."""
    return _GLOBAL_AUDIT_LOG


def record_event(record: AuditRecord, *, log: AuditLog | None = None) -> AuditRecord:
    """Record an audit event to the provided log or the global log."""
    target_log = log or _GLOBAL_AUDIT_LOG
    target_log.append(record)
    print(f"[AUDIT] {record.subject}::{record.action} -> {record.metadata}")
    return record
