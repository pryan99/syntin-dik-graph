"""Graph assembly and traversal helpers."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Iterable, List, Tuple


@dataclass(frozen=True)
class GraphEdge:
    """Represents a relationship between two DIKs."""

    source: str
    target: str
    edge_type: str = "SAME_AS"
    metadata: Dict[str, str] | None = None


class GraphBuilder:
    """Collects edges and writes them to a store."""

    def __init__(self):
        self._edges: List[GraphEdge] = []

    @property
    def edges(self) -> Tuple[GraphEdge, ...]:
        """Return the collected edges as an immutable tuple."""
        return tuple(self._edges)

    def add_edge(self, source: str, target: str, edge_type: str = "SAME_AS", metadata: Dict[str, str] | None = None) -> None:
        """Record an edge for later persistence."""
        self._edges.append(GraphEdge(source=source, target=target, edge_type=edge_type, metadata=metadata))

    def persist(self, store: "GraphStore") -> None:
        """Persist collected edges to the provided store."""
        for edge in self._edges:
            store.add_edge(edge)

    def clear(self) -> None:
        """Drop all staged edges."""
        self._edges.clear()


class GraphStore:
    """Minimal interface for graph persistence backends."""

    def add_edge(self, edge: GraphEdge) -> None:  # pragma: no cover - protocol method
        raise NotImplementedError

    def neighbors(self, node: str, edge_type: str | None = None) -> Iterable[GraphEdge]:  # pragma: no cover
        raise NotImplementedError


class InMemoryGraphStore(GraphStore):
    """Simple in-memory graph store for tests and demos."""

    def __init__(self):
        self._edges: List[GraphEdge] = []
        self._adjacency: Dict[str, List[GraphEdge]] = {}

    @property
    def edges(self) -> Tuple[GraphEdge, ...]:
        return tuple(self._edges)

    def add_edge(self, edge: GraphEdge) -> None:
        self._edges.append(edge)
        self._adjacency.setdefault(edge.source, []).append(edge)

    def neighbors(self, node: str, edge_type: str | None = None) -> Iterable[GraphEdge]:
        edges = self._adjacency.get(node, set())
        for edge in edges:
            if edge_type is None or edge.edge_type == edge_type:
                yield edge
