"""
Pydantic models for request / response contracts.
"""
from __future__ import annotations
from typing import Any
from pydantic import BaseModel, Field


class ExecuteRequest(BaseModel):
    source: str = Field(..., description="Python source code to execute and trace.")
    session_id: str | None = Field(
        None,
        description="Reuse an existing sandbox session.  Omit to create a new one.",
    )


class RefEdge(BaseModel):
    from_var: str = Field(alias="from")
    to_var: str = Field(alias="to")
    object_id: str

    class Config:
        populate_by_name = True


class TraceStep(BaseModel):
    step: int
    event: str                      # "line" | "return" | "exception"
    lineno: int
    line_src: str
    scope: str
    locals: dict[str, Any]          # serialized local namespace
    ref_edges: list[RefEdge]
    return_value: dict | None = None
    exception: dict | None = None


class ExecutionError(BaseModel):
    type: str
    message: str
    lineno: int | None = None
    traceback: str | None = None


class ExecuteResponse(BaseModel):
    session_id: str
    steps: list[TraceStep]
    error: ExecutionError | None = None
    total_steps: int
