"""Tests for rotation planning utilities."""

import pytest

from syntin_dik.rotation import RotationPlan


def test_rotation_plan_describe_and_schedule_steps():
    plan = RotationPlan(scope="tenant", identifier="tenant_a", current_version=1)
    assert plan.describe() == "Rotate tenant:tenant_a from v1 to v2"

    plan.schedule_step("pause-ingestion")
    plan.schedule_step("rotate-key")

    statuses = plan.step_status()
    assert statuses == {
        "pause-ingestion": "pending",
        "rotate-key": "pending",
    }


def test_mark_step_updates_status():
    plan = RotationPlan(scope="tenant", identifier="tenant_a", current_version=1)
    plan.schedule_step("pause-ingestion")
    plan.mark_step("pause-ingestion", "completed")

    assert plan.step_status()["pause-ingestion"] == "completed"


def test_mark_step_raises_for_unknown_step():
    plan = RotationPlan(scope="tenant", identifier="tenant_a", current_version=1)
    with pytest.raises(KeyError):
        plan.mark_step("nonexistent", "completed")
