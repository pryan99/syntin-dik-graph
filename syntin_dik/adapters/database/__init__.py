"""Database adapter scaffolding for graph persistence."""

from __future__ import annotations

from typing import Iterable

from syntin_dik.graph import GraphEdge, GraphStore, InMemoryGraphStore as CoreInMemoryGraphStore


class InMemoryGraphStore(CoreInMemoryGraphStore):
    """Alias that keeps the adapter namespace stable."""


class LoggingGraphStore(GraphStore):
    """Example adapter that proxies to another store while logging edges."""

    def __init__(self, delegate: GraphStore):
        self.delegate = delegate
        self.log: list[GraphEdge] = []

    def add_edge(self, edge: GraphEdge) -> None:
        self.log.append(edge)
        self.delegate.add_edge(edge)

    def neighbors(self, node: str, edge_type: str | None = None) -> Iterable[GraphEdge]:
        return self.delegate.neighbors(node, edge_type)
