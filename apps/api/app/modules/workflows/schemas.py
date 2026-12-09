"""Contracts for configurable workflow templates (definitions only)."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator


class WorkflowStepInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str = Field(min_length=1, max_length=80, pattern=r"^[a-zA-Z0-9_-]+$")
    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    enabled_by_default: StrictBool = True


class WorkflowTransitionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    from_step: str = Field(min_length=1, max_length=80)
    to_step: str = Field(min_length=1, max_length=80)
    rule: dict[str, object] = Field(default_factory=dict)


class WorkflowVersionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    steps: list[WorkflowStepInput] = Field(min_length=1, max_length=100)
    transitions: list[WorkflowTransitionInput] = Field(max_length=300)

    @model_validator(mode="after")
    def validate_structure(self) -> WorkflowVersionCreate:
        keys = [step.key for step in self.steps]
        if len(set(keys)) != len(keys):
            raise ValueError("Step keys must be unique")
        known = set(keys)
        edges: set[tuple[str, str]] = set()
        for transition in self.transitions:
            if transition.from_step not in known or transition.to_step not in known:
                raise ValueError("Transition endpoints must reference defined steps")
            edge = (transition.from_step, transition.to_step)
            if edge in edges:
                raise ValueError("Transitions must be unique by endpoints")
            edges.add(edge)
        return self


class WorkflowTemplateCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)
