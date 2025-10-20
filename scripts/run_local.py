#!/usr/bin/env python3
"""Local ingestion demo wiring together the scaffolded packages."""

import sys
from dataclasses import asdict
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from syntin_dik.normalization import create_default_registry
from syntin_dik.keys import InMemoryKeyManager, KeyDescriptor
from syntin_dik.dik import KeyRecipe
from syntin_dik.rotation import RotationPlan
from syntin_dik.audit import AuditRecord, record_event
from syntin_dik.adapters.kafka import KafkaPublisher
from syntin_dik.adapters.kms import LocalKMS
from syntin_dik.adapters.database import InMemoryGraphStore
from syntin_dik.ingest import DIKIngestionService


def main():
    registry = create_default_registry()

    kms = LocalKMS()
    key_manager = InMemoryKeyManager()
    descriptor = KeyDescriptor(scope="tenant", identifier="tenant_a", version=1)
    key_manager.register_key(descriptor, kms.fetch_key("tenant_a", 1))

    raw_payload = {"email": "Agent@example.com"}
    normalized_payload = registry.bulk_normalize(raw_payload, ["email"])
    recipe = KeyRecipe(name="email", fields=("email",))

    store = InMemoryGraphStore()
    service = DIKIngestionService(
        registry=registry,
        key_manager=key_manager,
        graph_store=store,
    )

    result = service.ingest(
        tenant_id="tenant_a",
        entity_type="person",
        key_descriptor=descriptor,
        raw_payload=raw_payload,
        recipes=[recipe],
        link_target="link::demo",
    )

    kafka = KafkaPublisher()
    kafka.send(
        "syntin.dik.local",
        {
            "tenant_id": "tenant_a",
            "entity_type": "person",
            "dik_map": result.dik_map,
        },
    )

    rotation_plan = RotationPlan(scope="tenant", identifier="tenant_a", current_version=1)

    primary_dik = next(iter(result.dik_map.values()))

    record_event(
        AuditRecord(
            subject=primary_dik,
            action="ingest_demo",
            metadata={
                "edges": [asdict(edge) for edge in result.edges],
                "rotation_plan": rotation_plan.describe(),
                "neighbors": [asdict(edge) for edge in store.neighbors(primary_dik)],
            },
        )
    )

    print("Run-local demo completed successfully.")


if __name__ == "__main__":
    main()
