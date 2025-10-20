"""KMS adapter scaffolding for retrieving cryptographic material."""


class LocalKMS:
    """Placeholder KMS adapter that returns static key material."""

    def __init__(self, material: bytes = b"local-dev-key"):
        self.material = material

    def fetch_key(self, tenant: str, version: int) -> bytes:
        return self.material
