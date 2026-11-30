from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.modules.workflows.schemas import WorkflowVersionCreate


def valid_version() -> dict[str, object]:
    return {
        "steps": [{"key": "alpha", "name": "Alpha"}, {"key": "beta", "name": "Beta"}],
        "transitions": [{"from_step": "alpha", "to_step": "beta"}],
    }


def test_workflow_version_requires_transition_endpoints_to_exist() -> None:
    payload = valid_version()
    payload["transitions"] = [{"from_step": "alpha", "to_step": "missing"}]
    with pytest.raises(ValidationError):
        WorkflowVersionCreate.model_validate(payload)


def test_workflow_version_rejects_duplicate_step_keys() -> None:
    payload = valid_version()
    payload["steps"] = [{"key": "alpha", "name": "A"}, {"key": "alpha", "name": "B"}]
    with pytest.raises(ValidationError):
        WorkflowVersionCreate.model_validate(payload)


def test_workflow_version_rejects_duplicate_transitions() -> None:
    payload = valid_version()
    payload["transitions"] = [
        {"from_step": "alpha", "to_step": "beta"},
        {"from_step": "alpha", "to_step": "beta"},
    ]
    with pytest.raises(ValidationError):
        WorkflowVersionCreate.model_validate(payload)


def test_workflow_version_accepts_arbitrary_declared_steps_without_business_meaning() -> None:
    validated = WorkflowVersionCreate.model_validate(valid_version())
    assert [step.key for step in validated.steps] == ["alpha", "beta"]
    assert validated.transitions[0].from_step == "alpha"
