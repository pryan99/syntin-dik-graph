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
    assert tenants_records[0]["behaviors"], "Behaviors should be populated for demo records"


def test_ui_root_serves_frontend():
    client = get_client()
    response = client.get("/")
    assert response.status_code == 200
    assert "<!DOCTYPE html>" in response.text
    assert "Syntin DIK Explorer" in response.text
