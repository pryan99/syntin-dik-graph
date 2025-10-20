"""Tests for graph utilities."""

from syntin_dik.graph import GraphBuilder, GraphEdge, InMemoryGraphStore


def test_graph_builder_persists_edges_to_store():
    builder = GraphBuilder()
    builder.add_edge("a", "b")
    builder.add_edge("a", "c", "KNOWS")

    store = InMemoryGraphStore()
    builder.persist(store)

    assert len(store.edges) == 2
    edge_types = {edge.edge_type for edge in store.edges}
    assert edge_types == {"SAME_AS", "KNOWS"}


def test_in_memory_store_neighbors_filters_by_edge_type():
    store = InMemoryGraphStore()
    store.add_edge(GraphEdge("a", "b", "SAME_AS"))
    store.add_edge(GraphEdge("a", "c", "OBSERVED_WITH"))

    same_as_neighbors = list(store.neighbors("a", edge_type="SAME_AS"))
    assert len(same_as_neighbors) == 1
    assert same_as_neighbors[0].target == "b"
