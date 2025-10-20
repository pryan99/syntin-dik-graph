"""Tests for normalization utilities."""

import pytest

from syntin_dik.normalization import (
    NormalizationError,
    NormalizerRegistry,
    create_default_registry,
)


def test_default_registry_contains_expected_strategies():
    registry = create_default_registry()
    assert {"email", "phone", "name", "ssn"} <= set(registry.available())


def test_email_normalization_lowercases_and_strips():
    registry = create_default_registry()
    normalized = registry.normalize("email", "  Agent@Example.COM  ")
    assert normalized == "agent@example.com"


def test_bulk_normalization_handles_multiple_fields():
    registry = create_default_registry()
    payload = {"email": "Person@Example.com", "phone": "(555) 867-5309"}
    normalized = registry.bulk_normalize(payload, ["email", "phone"])
    assert normalized == {
        "email": "person@example.com",
        "phone": "+1-555-867-5309",
    }


@pytest.mark.parametrize("value", ["", "not-an-email", "foo@bar"])
def test_invalid_email_raises(value):
    registry = create_default_registry()
    with pytest.raises(NormalizationError):
        registry.normalize("email", value)


def test_register_prevents_overwrite_without_flag():
    registry = NormalizerRegistry()
    registry.register("custom", lambda v: v)
    with pytest.raises(ValueError):
        registry.register("custom", lambda v: v)
