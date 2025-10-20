"""Tests for the DIK ingestion service."""

import pytest

from syntin_dik.audit import AuditLog
from syntin_dik.dik import KeyRecipe
from syntin_dik.ingest import DIKIngestionService
from syntin_dik.keys import InMemoryKeyManager, KeyDescriptor
from syntin_dik.normalization import create_default_registry
from syntin_dik.adapters.database import InMemoryGraphStore


def make_service():
    registry = create_default_registry()
    key_manager = InMemoryKeyManager()
    descriptor = KeyDescriptor(scope="tenant", identifier="tenant_a", version=1)
    key_manager.register_key(descriptor, b"tenant-key")
    store = InMemoryGraphStore()
    audit_log = AuditLog()
    service = DIKIngestionService(
        registry=registry,
        key_manager=key_manager,
        graph_store=store,
        audit_log=audit_log,
    )
    return service, descriptor, store, audit_log


def test_ingest_generates_diks_and_persists_edges():
    service, descriptor, store, audit_log = make_service()
    recipe = KeyRecipe(name="email", fields=("email",))

    result = service.ingest(
        tenant_id="tenant_a",
        entity_type="person",
        key_descriptor=descriptor,
        raw_payload={"email": "Agent@example.com"},
        recipes=[recipe],
        link_target="link::demo",
    )

    assert "email" in result.dik_map
    assert result.normalized_payload["email"] == "agent@example.com"
    assert len(store.edges) == 1
    assert store.edges[0].target == "link::demo"
    assert store.edges[0].edge_type == "MATCH::email"
    assert store.edges[0].metadata["recipe"] == "email"

    audit_records = audit_log.for_subject("tenant_a:person")
    assert len(audit_records) == 1
    assert audit_records[0].metadata["recipes"] == ["email"]


def test_ingest_rejects_missing_fields():
    service, descriptor, _, _ = make_service()
    recipe = KeyRecipe(name="email", fields=("email", "phone"))

    with pytest.raises(ValueError):
        service.ingest(
            tenant_id="tenant_a",
            entity_type="person",
            key_descriptor=descriptor,
            raw_payload={"email": "Agent@example.com"},
            recipes=[recipe],
        )


def test_ingest_requires_at_least_one_recipe():
    service, descriptor, _, _ = make_service()

    with pytest.raises(ValueError):
        service.ingest(
            tenant_id="tenant_a",
            entity_type="person",
            key_descriptor=descriptor,
            raw_payload={"email": "Agent@example.com"},
            recipes=[],
        )
