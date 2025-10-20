"""Tests for key management utilities."""

import pytest

from syntin_dik.keys import InMemoryKeyManager, KeyDescriptor, KeyNotFoundError


def test_register_and_retrieve_key_material():
    manager = InMemoryKeyManager()
    descriptor = KeyDescriptor(scope="tenant", identifier="tenant_a", version=1)
    material = b"secret"
    manager.register_key(descriptor, material)

    retrieved = manager.get_key(descriptor)
    assert retrieved == material


def test_rotate_key_increments_version_and_returns_descriptor():
    manager = InMemoryKeyManager()
    base_descriptor = KeyDescriptor(scope="tenant", identifier="tenant_a", version=1)
    manager.register_key(base_descriptor, b"v1")

    rotated_descriptor = manager.rotate_key("tenant", "tenant_a", b"v2")
    assert rotated_descriptor.version == 2
    assert manager.get_key(rotated_descriptor) == b"v2"


def test_missing_key_raises():
    manager = InMemoryKeyManager()
    descriptor = KeyDescriptor(scope="tenant", identifier="unknown", version=1)
    with pytest.raises(KeyNotFoundError):
        manager.get_key(descriptor)
