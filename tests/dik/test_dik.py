"""Tests for DIK generation utilities."""

import pytest

from syntin_dik.dik import KeyRecipe, RecipeError, generate_all, make_dik


def test_make_dik_is_deterministic_for_same_payload():
    recipe = KeyRecipe(name="email", fields=("email",))
    payload = {"email": "person@example.com"}
    key_material = b"tenant-key"

    dik_a = make_dik("tenant_a", "person", payload, recipe, key_material)
    dik_b = make_dik("tenant_a", "person", payload, recipe, key_material)

    assert dik_a == dik_b
    assert len(dik_a) == 32  # 16 bytes hex encoded


def test_generate_all_returns_mapping_by_recipe_name():
    recipes = [
        KeyRecipe(name="email", fields=("email",)),
        KeyRecipe(name="phone", fields=("phone",)),
    ]
    payload = {"email": "person@example.com", "phone": "+1-555-867-5309"}
    key_material = b"tenant-key"

    dik_map = generate_all("tenant_a", "person", payload, recipes, key_material)
    assert set(dik_map.keys()) == {"email", "phone"}


def test_missing_fields_raise_recipe_error():
    recipe = KeyRecipe(name="email", fields=("email",))
    with pytest.raises(RecipeError):
        make_dik("tenant_a", "person", {}, recipe, b"secret")
