"""Key rotation planning utilities."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List


@dataclass
class RotationStep:
    """Single step in a rotation plan."""

    name: str
    status: str = "pending"  # pending, running, completed, failed

    def mark(self, status: str) -> None:
        if status not in {"pending", "running", "completed", "failed"}:
            raise ValueError(f"Unsupported status '{status}' for rotation step")
        self.status = status


@dataclass
class RotationPlan:
    """Rotation plan capturing the sequence of actions to rotate a key."""

    scope: str
    identifier: str
    current_version: int
    steps: List[RotationStep] = field(default_factory=list)

    @property
    def next_version(self) -> int:
        return self.current_version + 1

    def describe(self) -> str:
        return f"Rotate {self.scope}:{self.identifier} from v{self.current_version} to v{self.next_version}"

    def schedule_step(self, name: str) -> RotationStep:
        step = RotationStep(name=name)
        self.steps.append(step)
        return step

    def step_status(self) -> Dict[str, str]:
        return {step.name: step.status for step in self.steps}

    def mark_step(self, name: str, status: str) -> None:
        for step in self.steps:
            if step.name == name:
                step.mark(status)
                return
        raise KeyError(f"No step named '{name}' in rotation plan")
