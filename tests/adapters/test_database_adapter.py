"""Tests for database adapters."""

from syntin_dik.adapters.database import InMemoryGraphStore, LoggingGraphStore
from syntin_dik.graph import GraphEdge


def test_logging_graph_store_proxies_to_delegate():
    delegate = InMemoryGraphStore()
    adapter = LoggingGraphStore(delegate)

    edge = GraphEdge(source="a", target="b")
    adapter.add_edge(edge)

    assert adapter.log == [edge]
    assert delegate.edges == (edge,)
