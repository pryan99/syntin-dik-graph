"""Tests for the FastAPI ingestion interface."""

from fastapi.testclient import TestClient

from syntin_dik.ingest.api import app


def get_client() -> TestClient:
    return TestClient(app)


def test_register_and_ingest_flow():
    client = get_client()
    client.post("/reset")

    descriptor = {"scope": "tenant", "identifier": "tenant_a", "version": 1}
    register_payload = {**descriptor, "material": "tenant-key"}
    register_response = client.post("/keys/register", json=register_payload)
    assert register_response.status_code == 200

    ingest_payload = {
        "tenant_id": "tenant_a",
        "entity_type": "person",
        "key_descriptor": descriptor,
        "payload": {"email": "Agent@example.com"},
        "asset_label": "Demo Asset",
        "link_target": "link::demo",
    }
    ingest_response = client.post("/ingest", json=ingest_payload)
    assert ingest_response.status_code == 200
    data = ingest_response.json()
    assert data["normalized_payload"]["email"] == "agent@example.com"
    assert "email" in data["dik_map"]
    assert len(data["edges"]) == 1
    assert data["edges"][0]["target"] == "link::demo"
    assert data["edges"][0]["edge_type"] == "MATCH::email"
    assert data["edges"][0]["metadata"]["recipe"] == "email"

    edges_response = client.get("/graph/edges")
    assert edges_response.status_code == 200
    edges = edges_response.json()["edges"]
    assert len(edges) == 1
    assert edges[0]["source"] == data["edges"][0]["source"]
    assert edges[0]["metadata"]["recipe"] == "email"

    neighbors_response = client.get(f"/graph/nodes/{edges[0]['source']}/neighbors")
    assert neighbors_response.status_code == 200
    neighbors = neighbors_response.json()["edges"]
    assert len(neighbors) == 1

    audit_response = client.get("/audit")
    assert audit_response.status_code == 200
    records = audit_response.json()["records"]
    assert len(records) == 1
    assert records[0]["subject"] == "tenant_a:person"

    summary_response = client.get("/report/summary")
    assert summary_response.status_code == 200
    summary = summary_response.json()
    assert summary["graph"]["edge_count"] == 1
    assert summary["tenants"][0]["records"][0]["asset_label"] == "Demo Asset"
    assert summary["tenants"][0]["records"][0]["raw_payload"]["email"] == "Agent@example.com"
    assert summary["tenants"][0]["records"][0]["edge_targets"]["email"] == "link::demo"

    network_response = client.get("/graph/network")
    assert network_response.status_code == 200
    network = network_response.json()
    assert any(node["type"] == "asset" for node in network["nodes"])
    assert any(node["type"] == "person" and node.get("tenant_id") == "tenant_a" for node in network["nodes"])
    assert any(link["type"] == "PERSON::asset" for link in network["links"])
    assert any(
        "email" in (link["metadata"].get("recipes") or [])
        for link in network["links"]
    )


def test_ingest_without_registered_key_returns_404():
    client = get_client()
    client.post("/reset")

    descriptor = {"scope": "tenant", "identifier": "tenant_a", "version": 99}
    ingest_payload = {
        "tenant_id": "tenant_a",
        "entity_type": "person",
        "key_descriptor": descriptor,
        "payload": {"email": "Agent@example.com"},
    }
    response = client.post("/ingest", json=ingest_payload)
    assert response.status_code == 404


def test_demo_population_creates_shared_assets():
    client = get_client()
    response = client.post("/demo/populate", params={"seed": 42})
    assert response.status_code == 200
    summary = response.json()

    assert len(summary["tenants"]) == 5
    graph = summary["graph"]
    assert graph["edge_count"] >= 500
    shared_assets = [
        asset
        for asset in graph["assets"]
        if len(asset["tenants"]) > 1 and asset["link_target"] == "asset::global::shadow-fox"
    ]
    assert shared_assets, "Expected Shadow Fox asset to be shared across tenants"

    network_response = client.get("/graph/network")
    assert network_response.status_code == 200
    network = network_response.json()
    assert len(network["nodes"]) >= 200
    assert len(network["links"]) >= 200
    assert any(link["type"] == "PERSON::asset" for link in network["links"])
    tenants_records = summary["tenants"][0]["records"]
    assert tenants_records
    behavior_records = [record for record in tenants_records if record.get("entity_type") == "behavior"]
    assert behavior_records, "Expected dedicated behavior records in the demo dataset"
    assert behavior_records[0]["behaviors"], "Behavior records should include event samples"


def test_ui_root_serves_frontend():
    client = get_client()
    response = client.get("/")
    assert response.status_code == 200
    assert "<!doctype html>" in response.text.lower()
    assert "Syntin DIK Explorer" in response.text


def test_behavior_ingest_creates_behavior_node_and_edge():
    client = get_client()
    client.post("/reset")

    descriptor = {"scope": "tenant", "identifier": "tenant_behavior", "version": 1}
    register_payload = {**descriptor, "material": "behavior-key"}
    register_response = client.post("/keys/register", json=register_payload)
    assert register_response.status_code == 200

    person_payload = {
        "tenant_id": "tenant_behavior",
        "entity_type": "person",
        "key_descriptor": descriptor,
        "payload": {"email": "shadow.fox@example.com"},
        "asset_label": "Shadow Fox",
        "link_target": "asset::global::shadow-fox",
    }
    person_response = client.post("/ingest", json=person_payload)
    assert person_response.status_code == 200

    behavior_payload = {
        "tenant_id": "tenant_behavior",
        "entity_type": "behavior",
        "key_descriptor": descriptor,
        "payload": {"email": "shadow.fox@example.com"},
        "asset_label": "Purchase: Phone",
        "link_target": "behavior::tenant_behavior::purchase-001",
        "behaviors": [
            {"type": "purchase", "detail": "SKU-100", "timestamp": 1_700_000_123},
        ],
    }
    behavior_response = client.post("/ingest", json=behavior_payload)
    assert behavior_response.status_code == 200

    network_response = client.get("/graph/network")
    assert network_response.status_code == 200
    network = network_response.json()

    behavior_nodes = [node for node in network["nodes"] if node["type"] == "behavior"]
    assert behavior_nodes, "Expected at least one behavior node in the network"
    behavior_node = behavior_nodes[0]
    assert behavior_node["behavior_count"] >= 1
    assert behavior_node["behaviors"], "Behavior node should expose sampled events"

    person_behavior_links = [
        link
        for link in network["links"]
        if link["type"] == "PERSON::behavior" and link["target"] == behavior_node["id"]
    ]
    assert person_behavior_links, "Expected a PERSON::behavior link connecting to the behavior node"
    metadata = person_behavior_links[0].get("metadata") or {}
    assert "email" in (metadata.get("recipes") or [])
    assert "purchase" in (metadata.get("behavior_types") or [])
    assert "email" in (metadata.get("matched_fields") or [])
    assert "shadow.fox@example.com" in (metadata.get("matched_values") or [])
