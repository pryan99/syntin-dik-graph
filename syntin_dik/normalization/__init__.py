"""Normalization utilities for canonicalizing identifiers before hashing."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Callable, Dict, Iterable, Mapping


class NormalizationError(ValueError):
    """Raised when a normalization strategy cannot process the provided value."""


Strategy = Callable[[str], str]

EMAIL_REGEX = re.compile(r"^[^@]+@[^@]+\.[^@]+$")


def _normalize_email(value: str) -> str:
    cleaned = value.strip().lower()
    if not cleaned or "@" not in cleaned or not EMAIL_REGEX.match(cleaned):
        raise NormalizationError(f"Invalid email value: {value!r}")
    local, domain = cleaned.split("@", maxsplit=1)
    return f"{local}@{domain}"


def _normalize_phone(value: str) -> str:
    digits = re.sub(r"\D", "", value)
    if not digits:
        raise NormalizationError(f"Invalid phone value: {value!r}")
    if digits.startswith("1") and len(digits) == 11:
        digits = digits[1:]
    if len(digits) < 10:
        raise NormalizationError(f"Phone value too short: {value!r}")
    return f"+1-{digits[:3]}-{digits[3:6]}-{digits[6:]}"


def _normalize_name(value: str) -> str:
    cleaned = " ".join(part.capitalize() for part in value.strip().split())
    if not cleaned:
        raise NormalizationError("Name value cannot be empty")
    return cleaned


def _normalize_ssn(value: str) -> str:
    digits = re.sub(r"\D", "", value)
    if len(digits) != 9:
        raise NormalizationError("SSN must contain 9 digits")
    return f"{digits[:3]}-{digits[3:5]}-{digits[5:]}"


DEFAULT_STRATEGIES: Mapping[str, Strategy] = {
    "email": _normalize_email,
    "phone": _normalize_phone,
    "name": _normalize_name,
    "ssn": _normalize_ssn,
}


@dataclass
class NormalizerRegistry:
    """Registry of normalization strategies keyed by semantic identifier."""

    strategies: Dict[str, Strategy] = field(default_factory=dict)

    def register(self, name: str, func: Strategy, *, override: bool = False) -> None:
        """Register a normalization callable under a short name."""
        if not override and name in self.strategies:
            raise ValueError(f"Normalizer '{name}' already registered")
        self.strategies[name] = func

    def get(self, name: str) -> Strategy:
        """Return a normalization callable, raising KeyError if missing."""
        try:
            return self.strategies[name]
        except KeyError as exc:
            raise KeyError(f"Normalizer '{name}' is not registered") from exc

    def normalize(self, name: str, value: str) -> str:
        """Normalize a value using the registered strategy."""
        return self.get(name)(value)

    def bulk_normalize(self, mapping: Mapping[str, str], fields: Iterable[str]) -> Dict[str, str]:
        """Normalize a set of fields from a mapping, returning a new dict."""
        return {field: self.normalize(field, mapping[field]) for field in fields}

    def available(self) -> Iterable[str]:
        """Return the names of registered normalizers."""
        return self.strategies.keys()


def create_default_registry() -> NormalizerRegistry:
    """Return a registry pre-populated with default strategies."""
    registry = NormalizerRegistry()
    for name, strategy in DEFAULT_STRATEGIES.items():
        registry.register(name, strategy)
    return registry
