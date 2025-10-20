"""Dynamic Identification Key (DIK) generation utilities."""

from __future__ import annotations

import hmac
import hashlib
from dataclasses import dataclass
from typing import Dict, Iterable, Mapping, Sequence


class RecipeError(ValueError):
    """Raised when a recipe cannot be applied to the provided payload."""


@dataclass(frozen=True)
class KeyRecipe:
    """Definition of a DIK recipe."""

    name: str
    fields: Sequence[str]

    def validate_payload(self, payload: Mapping[str, str]) -> None:
        """Ensure the payload contains all fields required by the recipe."""
        missing = [field for field in self.fields if field not in payload]
        if missing:
            raise RecipeError(f"Missing fields for recipe '{self.name}': {missing}")


def _canonical_payload(entity_type: str, recipe: KeyRecipe, payload: Mapping[str, str]) -> str:
    recipe.validate_payload(payload)
    field_values = "|".join(f"{field}:{payload[field]}" for field in recipe.fields)
    return f"{entity_type}|{recipe.name}|{field_values}"


def make_dik(
    tenant_id: str,
    entity_type: str,
    payload: Mapping[str, str],
    recipe: KeyRecipe,
    key_material: bytes,
    *,
    schema_version: int = 1,
    digest_size: int = 16,
) -> str:
    """Generate a DIK as a hex-encoded string."""
    canonical = f"sdi:v{schema_version}|{tenant_id}|{_canonical_payload(entity_type, recipe, payload)}"
    digest = hmac.new(key_material, canonical.encode("utf-8"), hashlib.sha256).digest()[:digest_size]
    return digest.hex()


def generate_all(
    tenant_id: str,
    entity_type: str,
    payload: Mapping[str, str],
    recipes: Iterable[KeyRecipe],
    key_material: bytes,
    *,
    schema_version: int = 1,
) -> Dict[str, str]:
    """Generate DIKs for each recipe, returning a mapping of recipe name to DIK."""
    return {
        recipe.name: make_dik(
            tenant_id=tenant_id,
            entity_type=entity_type,
            payload=payload,
            recipe=recipe,
            key_material=key_material,
            schema_version=schema_version,
        )
        for recipe in recipes
    }
