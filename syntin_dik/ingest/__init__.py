"""Ingestion services that orchestrate normalization, key lookup, and graph writes."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Iterable, Mapping, MutableMapping, Sequence

from syntin_dik.audit import AuditLog, AuditRecord, get_global_audit_log, record_event
from syntin_dik.dik import KeyRecipe, generate_all
from syntin_dik.graph import GraphBuilder, GraphEdge, GraphStore
from syntin_dik.keys import KeyDescriptor, KeyManager
from syntin_dik.normalization import NormalizerRegistry


@dataclass
class IngestionResult:
    """Result returned by the ingestion service."""

    normalized_payload: MutableMapping[str, str]
    dik_map: MutableMapping[str, str]
    edges: Sequence[GraphEdge] = field(default_factory=tuple)


class DIKIngestionService:
    """Coordinates the DIK ingestion workflow."""

    def __init__(
        self,
        *,
        registry: NormalizerRegistry,
        key_manager: KeyManager,
        graph_store: GraphStore,
        audit_log: AuditLog | None = None,
    ):
        self.registry = registry
        self.key_manager = key_manager
        self.graph_store = graph_store
        self.audit_log = audit_log or get_global_audit_log()

    def ingest(
        self,
        *,
        tenant_id: str,
        entity_type: str,
        key_descriptor: KeyDescriptor,
        raw_payload: Mapping[str, str],
        recipes: Iterable[KeyRecipe],
        link_target: str | None = None,
    ) -> IngestionResult:
        """Create DIKs for the provided payload and persist graph edges."""
        recipes = tuple(recipes)
        if not recipes:
            raise ValueError("At least one recipe must be provided")

        required_fields = {field for recipe in recipes for field in recipe.fields}
        missing = [field for field in required_fields if field not in raw_payload]
        if missing:
            raise ValueError(f"Missing fields in payload: {missing}")

        field_order = sorted(required_fields)
        normalized = self.registry.bulk_normalize(raw_payload, field_order)
        key_material = self.key_manager.get_key(key_descriptor)
        dik_map = generate_all(
            tenant_id=tenant_id,
            entity_type=entity_type,
            payload=normalized,
            recipes=recipes,
            key_material=key_material,
        )

        builder = GraphBuilder()
        edges = []
        for recipe_name, dik_value in dik_map.items():
            target = link_target or f"link::{tenant_id}::{recipe_name}"
            edge_type = f"MATCH::{recipe_name}" if link_target else f"DERIVED::{recipe_name}"
            metadata = {
                "tenant_id": tenant_id,
                "entity_type": entity_type,
                "recipe": recipe_name,
            }
            edge = GraphEdge(
                source=dik_value,
                target=target,
                edge_type=edge_type,
                metadata=metadata,
            )
            builder.add_edge(edge.source, edge.target, edge.edge_type, metadata=metadata)
            edges.append(edge)

        builder.persist(self.graph_store)
        builder.clear()

        metadata = {
            "tenant_id": tenant_id,
            "entity_type": entity_type,
            "recipes": list(dik_map.keys()),
            "link_target": link_target,
        }
        record_event(
            AuditRecord(
                subject=f"{tenant_id}:{entity_type}",
                action="ingest",
                metadata=metadata,
            ),
            log=self.audit_log,
        )

        return IngestionResult(
            normalized_payload=dict(normalized),
            dik_map=dict(dik_map),
            edges=tuple(edges),
        )
