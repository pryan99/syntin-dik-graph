"""Kafka adapter scaffolding for ingestion publishers."""


class KafkaPublisher:
    """Placeholder publisher that mimics a send API."""

    def send(self, topic: str, payload: dict) -> None:
        print(f"[KAFKA:{topic}] {payload}")
