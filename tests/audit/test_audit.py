"""Tests for audit logging utilities."""

from syntin_dik.audit import AuditLog, AuditRecord, get_global_audit_log, record_event


def test_record_event_appends_to_log():
    log = AuditLog()
    record = AuditRecord(subject="dik-1", action="created", metadata={"recipe": "email"})

    record_event(record, log=log)

    stored = log.for_subject("dik-1")
    assert len(stored) == 1
    assert stored[0].action == "created"


def test_global_log_collects_events():
    global_log = get_global_audit_log()
    initial_count = len(list(global_log))

    record_event(AuditRecord(subject="dik-2", action="linked", metadata={"domain": "demo"}))

    assert len(list(global_log)) == initial_count + 1
