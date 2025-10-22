"""FastAPI application exposing the ingestion workflow and graph state."""

from __future__ import annotations

from dataclasses import asdict
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Sequence

from fastapi import FastAPI, HTTPException
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from syntin_dik.adapters.database import InMemoryGraphStore
from syntin_dik.audit import AuditLog, AuditRecord
from syntin_dik.dik import KeyRecipe
from syntin_dik.ingest import DIKIngestionService, IngestionResult
from syntin_dik.ingest.demo import build_summary, load_demo_dataset, make_tenant_anchor_id
from syntin_dik.keys import InMemoryKeyManager, KeyDescriptor, KeyNotFoundError
from syntin_dik.normalization import NormalizerRegistry, create_default_registry


class KeyDescriptorModel(BaseModel):
    """Serializable representation of a key descriptor."""

    scope: str
    identifier: str
    version: int

    def to_descriptor(self) -> KeyDescriptor:
        return KeyDescriptor(scope=self.scope, identifier=self.identifier, version=self.version)


class KeyRegistrationRequest(KeyDescriptorModel):
    """Request body for registering key material."""

    material: str = Field(..., description="Key material as a UTF-8 string.")


class RecipeModel(BaseModel):
    """Serializable recipe definition."""

    name: str
    fields: List[str]

    def to_recipe(self) -> KeyRecipe:
        return KeyRecipe(name=self.name, fields=tuple(self.fields))


class IngestRequest(BaseModel):
    """Request body accepted by the ingestion endpoint."""

    tenant_id: str
    entity_type: str
    key_descriptor: KeyDescriptorModel
    payload: Dict[str, str]
    asset_label: Optional[str] = Field(
        None,
        description="Optional human-friendly label for the asset represented by this payload.",
    )
    behaviors: Optional[List[Dict[str, str]]] = Field(
        None,
        description="Optional list of behavior events associated with the payload.",
    )
    recipes: Optional[List[RecipeModel]] = Field(
        None,
        description="Recipes to apply. Defaults to single-field recipes based on payload keys when omitted.",
    )
    link_target: Optional[str] = Field(
        None,
        description="Optional link target for the generated edges.",
    )


class EdgeModel(BaseModel):
    """Graph edge representation returned by the API."""

    source: str
    target: str
    edge_type: str
    metadata: Dict[str, str] = Field(default_factory=dict)

    @classmethod
    def from_edge(cls, edge) -> "EdgeModel":
        data = asdict(edge)
        metadata = data.pop("metadata", {}) or {}
        return cls(**data, metadata=dict(metadata))


class IngestResponse(BaseModel):
    """Response returned after a successful ingest."""

    normalized_payload: Dict[str, str]
    dik_map: Dict[str, str]
    edges: Sequence[EdgeModel]


class AuditRecordModel(BaseModel):
    """Audit record serialization."""

    subject: str
    action: str
    metadata: Dict

    @classmethod
    def from_record(cls, record: AuditRecord) -> "AuditRecordModel":
        return cls(subject=record.subject, action=record.action, metadata=dict(record.metadata))


class AppState:
    """Container for the runtime objects backing the API."""

    def __init__(self) -> None:
        self._init_state()

    def _init_state(self) -> None:
        self.registry: NormalizerRegistry = create_default_registry()
        self.key_manager = InMemoryKeyManager()
        self.graph_store = InMemoryGraphStore()
        self.audit_log = AuditLog()
        self.ingestions: List[Dict[str, object]] = []
        self.service = DIKIngestionService(
            registry=self.registry,
            key_manager=self.key_manager,
            graph_store=self.graph_store,
            audit_log=self.audit_log,
        )

    def reset(self) -> None:
        """Reset in-memory stores to their initial state."""
        self._init_state()

    def record_ingestion(self, entry: Dict[str, object]) -> None:
        """Track ingestion metadata for later summarization."""
        edge_targets = dict(entry.get("edge_targets", {}))
        link_target = entry.get("link_target") or next(iter(edge_targets.values()), None)
        asset_label = entry.get("asset_label") or link_target or "unlabelled-asset"
        sanitized = {
            "tenant_id": entry.get("tenant_id"),
            "entity_type": entry.get("entity_type"),
            "asset_label": asset_label,
            "link_target": link_target,
            "recipes": list(entry.get("recipes", [])),
            "raw_payload": dict(entry.get("raw_payload", {})),
            "normalized_payload": dict(entry.get("normalized_payload", {})),
            "dik_map": dict(entry.get("dik_map", {})),
            "edge_targets": edge_targets,
            "behaviors": list(entry.get("behaviors", [])),
            "record_id": entry.get("record_id"),
        }
        self.ingestions.append(sanitized)

    def summary(self) -> Dict[str, object]:
        """Return an aggregate summary of the current graph and ingestions."""
        return build_summary(self.service, self.ingestions, self.audit_log)


state = AppState()
app = FastAPI(title="Syntin DIK Graph API", version="0.1.0")
UI_DIR = Path(__file__).resolve().parent / "ui"

if UI_DIR.exists():
    app.mount("/ui", StaticFiles(directory=UI_DIR), name="ui")


def _ensure_recipes(recipes: Optional[List[RecipeModel]], payload: Dict[str, str]) -> Iterable[KeyRecipe]:
    if recipes:
        return [recipe.to_recipe() for recipe in recipes]
    return [KeyRecipe(name=field, fields=(field,)) for field in payload.keys()]


def _to_ingest_response(result: IngestionResult) -> IngestResponse:
    return IngestResponse(
        normalized_payload=dict(result.normalized_payload),
        dik_map=dict(result.dik_map),
        edges=[EdgeModel.from_edge(edge) for edge in result.edges],
    )


def _network_from_summary(summary: Dict[str, object]) -> Dict[str, object]:
    """Derive a graph network payload (nodes + links) from the summary."""
    nodes: Dict[str, Dict[str, object]] = {}
    graph = summary.get("graph", {})
    links: List[Dict[str, object]] = []

    # Asset nodes seeded from graph assets.
    for asset in graph.get("assets", []):
        link_target = asset.get("link_target")
        if not link_target:
            continue
        labels = {source.get("asset_label") for source in asset.get("sources", []) if source.get("asset_label")}
        label = next(iter(labels), link_target.split("::")[-1])
        entity_types = sorted(
            {
                source.get("entity_type")
                for source in asset.get("sources", [])
                if source.get("entity_type")
            }
        )
        nodes[link_target] = {
            "id": link_target,
            "label": label,
            "type": "asset",
            "tenants": asset.get("tenants", []),
            "dik_count": asset.get("dik_count"),
            "entity_types": entity_types,
            "entity_type": entity_types[0] if entity_types else None,
            "behavior_count": 0,
            "behaviors": [],
        }

    person_nodes: Dict[tuple[str, str], Dict[str, object]] = {}
    person_edge_metadata: Dict[tuple[str, str], Dict[str, object]] = {}

    for tenant in summary.get("tenants", []):
        tenant_id = tenant.get("tenant_id")
        if not tenant_id:
            continue
        default_entity_type = tenant.get("entity_type")
        for record in tenant.get("records", []):
            asset_label = record.get("asset_label")
            record_entity_type = record.get("entity_type") or default_entity_type
            record_id = record.get("record_id")
            recipes = list(record.get("recipes", []))
            behaviors = record.get("behaviors") or []
            behavior_samples = [
                {
                    "type": behavior.get("type"),
                    "detail": behavior.get("detail"),
                    "timestamp": behavior.get("timestamp"),
                }
                for behavior in behaviors
                if isinstance(behavior, dict)
            ]
            link_targets: set[str] = set()
            edge_targets = record.get("edge_targets") or {}
            for target in edge_targets.values():
                if target:
                    link_targets.add(target)
            if record.get("link_target"):
                link_targets.add(record["link_target"])
            if not link_targets:
                continue
            for link_target in link_targets:
                person_key = (tenant_id, link_target)
                node = person_nodes.get(person_key)
                if node is None:
                    person_id = f"person::{tenant_id}::{link_target}"
                    node = {
                        "id": person_id,
                        "label": asset_label or link_target.split("::")[-1],
                        "type": "person",
                        "tenant_id": tenant_id,
                        "asset_ids": {link_target},
                        "recipes": set(recipes),
                        "entity_types": set(filter(None, [record_entity_type])),
                        "record_ids": set(filter(None, [record_id])),
                        "record_count": 1,
                        "behavior_count": len(behaviors),
                        "behaviors": [],
                        "dik_map": {},
                    }
                    person_nodes[person_key] = node
                else:
                    node["asset_ids"].add(link_target)
                    if asset_label and not node.get("label"):
                        node["label"] = asset_label
                    if record_id:
                        node["record_ids"].add(record_id)
                    node["record_count"] += 1
                    node["recipes"].update(recipes)
                    if record_entity_type:
                        node["entity_types"].add(record_entity_type)
                    node["behavior_count"] += len(behaviors)

                record_dik_map = record.get("dik_map") or {}
                if record_dik_map:
                    node_dik_map = node.setdefault("dik_map", {})
                    for recipe_name, dik_value in record_dik_map.items():
                        if not dik_value:
                            continue
                        values = node_dik_map.setdefault(recipe_name, set())
                        values.add(dik_value)

                node_behaviors = node.setdefault("behaviors", [])
                for sample in behavior_samples:
                    if len(node_behaviors) >= 12:
                        break
                    node_behaviors.append(sample)

                edge_key = (node["id"], link_target)
                metadata = person_edge_metadata.get(edge_key)
                if metadata is None:
                    metadata = {
                        "tenant_id": tenant_id,
                        "entity_types": set(filter(None, [record_entity_type])),
                        "recipes": set(recipes),
                        "record_ids": set(filter(None, [record_id])),
                        "record_count": 1,
                        "behavior_count": len(behaviors),
                        "behavior_samples": [],
                    }
                    person_edge_metadata[edge_key] = metadata
                else:
                    metadata["recipes"].update(recipes)
                    if record_entity_type:
                        metadata["entity_types"].add(record_entity_type)
                    if record_id:
                        metadata["record_ids"].add(record_id)
                    metadata["record_count"] += 1
                    metadata["behavior_count"] += len(behaviors)

                edge_behaviors = metadata.setdefault("behavior_samples", [])
                for sample in behavior_samples:
                    if len(edge_behaviors) >= 12:
                        break
                    edge_behaviors.append(sample)

    for node in person_nodes.values():
        recipes = sorted(node["recipes"])
        entity_types = sorted(node["entity_types"])
        record_ids = sorted(node["record_ids"])
        asset_ids = sorted(node["asset_ids"])
        behavior_samples = node.get("behaviors", [])
        behavior_types = sorted(
            {
                sample.get("type")
                for sample in behavior_samples
                if isinstance(sample, dict) and sample.get("type")
            }
        )
        dik_map_raw = node.get("dik_map") or {}
        dik_map: Dict[str, List[str]] = {
            recipe: sorted(values)
            for recipe, values in dik_map_raw.items()
        }
        dik_entries = [
            {"recipe": recipe, "value": value}
            for recipe, values in dik_map.items()
            for value in values
        ]

        nodes[node["id"]] = {
            "id": node["id"],
            "label": node.get("label") or asset_ids[0] if asset_ids else node["id"],
            "type": "person",
            "tenant_id": node["tenant_id"],
            "asset_ids": asset_ids,
            "recipes": recipes,
            "entity_types": entity_types,
            "entity_type": entity_types[0] if entity_types else None,
            "record_ids": record_ids,
            "record_count": node["record_count"],
            "behavior_count": node["behavior_count"],
            "behaviors": behavior_samples,
            "behavior_types": behavior_types,
            "dik_entries": dik_entries[:12],
            "dik_count": sum(len(values) for values in dik_map.values()),
        }

        asset_node = nodes.get(asset_ids[0]) if asset_ids else None
        if asset_node:
            asset_behaviors = asset_node.setdefault("behaviors", [])
            combined = asset_behaviors + behavior_samples
            asset_node["behaviors"] = combined[:12]
            asset_node["behavior_count"] = asset_node.get("behavior_count", 0) + node["behavior_count"]

    for (person_id, link_target), metadata in person_edge_metadata.items():
        recipes = sorted(metadata["recipes"])
        entity_types = sorted(metadata["entity_types"])
        record_ids = sorted(metadata["record_ids"]) 
        behavior_samples = metadata.get("behavior_samples", [])
        links.append(
            {
                "source": person_id,
                "target": link_target,
                "type": "PERSON::asset",
                "metadata": {
                    "tenant_id": metadata["tenant_id"],
                    "entity_types": entity_types,
                    "recipes": recipes,
                    "record_ids": record_ids,
                    "record_count": metadata["record_count"],
                    "behavior_count": metadata["behavior_count"],
                    "behavior_samples": behavior_samples,
                },
            }
        )

    return {"nodes": list(nodes.values()), "links": links}



@app.get("/", response_class=HTMLResponse)
def index() -> str:
    """Serve the interactive UI for exploring the graph."""
    index_path = UI_DIR / "index.html"
    if not index_path.exists():
        return "<h1>UI assets missing</h1>"
    return index_path.read_text(encoding="utf-8")


@app.post("/keys/register")
def register_key(request: KeyRegistrationRequest) -> Dict[str, str]:
    """Register key material for a descriptor."""
    descriptor = request.to_descriptor()
    state.key_manager.register_key(descriptor, request.material.encode("utf-8"))
    return {"status": "registered"}


@app.post("/ingest", response_model=IngestResponse)
def ingest(request: IngestRequest) -> IngestResponse:
    """Run the ingestion workflow for the provided payload."""
    descriptor = request.key_descriptor.to_descriptor()
    try:
        service_recipes = tuple(_ensure_recipes(request.recipes, request.payload))
        result = state.service.ingest(
            tenant_id=request.tenant_id,
            entity_type=request.entity_type,
            key_descriptor=descriptor,
            raw_payload=request.payload,
            recipes=service_recipes,
            link_target=request.link_target,
        )
    except KeyNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    response = _to_ingest_response(result)
    edge_targets: Dict[str, str] = {}
    tenant_anchors: Dict[str, str] = {}
    for edge in result.edges:
        recipe_name = (edge.metadata or {}).get("recipe")
        if recipe_name:
            edge_targets[recipe_name] = edge.target
            tenant_anchors[recipe_name] = make_tenant_anchor_id(
                request.tenant_id,
                recipe_name,
                edge.target,
            )
    state.record_ingestion(
        {
            "tenant_id": request.tenant_id,
            "entity_type": request.entity_type,
            "asset_label": request.asset_label,
            "link_target": request.link_target,
            "recipes": [recipe.name for recipe in service_recipes],
            "raw_payload": dict(request.payload),
            "normalized_payload": dict(response.normalized_payload),
            "dik_map": dict(response.dik_map),
            "edge_targets": edge_targets,
            "behaviors": list(request.behaviors or []),
            "tenant_anchors": tenant_anchors,
        }
    )
    return response


@app.get("/graph/edges")
def list_edges() -> Dict[str, Sequence[EdgeModel]]:
    """Return all edges currently stored."""
    edges = [EdgeModel.from_edge(edge) for edge in state.graph_store.edges]
    return {"edges": edges}


@app.get("/graph/nodes/{node}/neighbors")
def list_neighbors(node: str) -> Dict[str, Sequence[EdgeModel]]:
    """Return neighbors for a specific node."""
    edges = [EdgeModel.from_edge(edge) for edge in state.graph_store.neighbors(node)]
    return {"edges": edges}


@app.get("/graph/network")
def get_graph_network() -> Dict[str, object]:
    """Return a D3-friendly view of the current graph."""
    summary = state.summary()
    return _network_from_summary(summary)


@app.get("/audit")
def get_audit_records() -> Dict[str, Sequence[AuditRecordModel]]:
    """Return audit records captured during ingestion."""
    records = [AuditRecordModel.from_record(record) for record in state.audit_log]
    return {"records": records}


@app.post("/reset")
def reset_state() -> Dict[str, str]:
    """Reset in-memory state (intended for development and tests)."""
    state.reset()
    return {"status": "reset"}


@app.post("/demo/populate")
def populate_demo(seed: int = 42) -> Dict[str, object]:
    """Populate the in-memory stores with a multi-tenant demo dataset."""
    state.reset()
    summary = load_demo_dataset(
        state.service,
        state.key_manager,
        seed=seed,
        on_ingest=state.record_ingestion,
    )
    return summary


@app.get("/report/summary")
def get_summary() -> Dict[str, object]:
    """Return the current aggregate summary across tenants and graph."""
    return state.summary()
