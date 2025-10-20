"""Key management interfaces for tenant and domain scoped secrets."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Tuple


class KeyNotFoundError(KeyError):
    """Raised when a requested key could not be found."""


@dataclass(frozen=True)
class KeyDescriptor:
    """Description of a managed key."""

    scope: str
    identifier: str
    version: int

    def storage_key(self) -> Tuple[str, str, int]:
        """Return an immutable tuple used by key stores."""
        return (self.scope, self.identifier, self.version)


class KeyManager:
    """Base key manager that concrete implementations should extend."""

    def get_key(self, descriptor: KeyDescriptor) -> bytes:
        raise NotImplementedError("Implement secure key retrieval")


class InMemoryKeyManager(KeyManager):
    """Simple in-memory key store for development and testing."""

    def __init__(self):
        self._store: Dict[Tuple[str, str, int], bytes] = {}

    def register_key(self, descriptor: KeyDescriptor, material: bytes) -> None:
        """Register key material for the given descriptor."""
        self._store[descriptor.storage_key()] = material

    def rotate_key(self, scope: str, identifier: str, new_material: bytes) -> KeyDescriptor:
        """Rotate a key by incrementing its version and storing new material."""
        latest_version = self._latest_version(scope, identifier)
        descriptor = KeyDescriptor(scope=scope, identifier=identifier, version=latest_version + 1)
        self.register_key(descriptor, new_material)
        return descriptor

    def get_key(self, descriptor: KeyDescriptor) -> bytes:
        try:
            return self._store[descriptor.storage_key()]
        except KeyError as exc:
            raise KeyNotFoundError(
                f"Key not found for scope={descriptor.scope} id={descriptor.identifier} v={descriptor.version}"
            ) from exc

    def _latest_version(self, scope: str, identifier: str) -> int:
        versions = [version for s, i, version in self._store if s == scope and i == identifier]
        return max(versions) if versions else 0
