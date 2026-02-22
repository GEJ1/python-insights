"""
Python Insights – Execution Tracer
====================================
Uses sys.settrace to capture every line/call/return event in user code
and emits a sequence of TraceStep objects, each containing the full
serialized state of the local namespace at that moment.

Usage
-----
    from backend.core.tracer import trace_code

    steps = trace_code(source_code)   # list[dict]

Each step dict is ready to be returned as JSON from the FastAPI endpoint.
"""

from __future__ import annotations

import sys
import ast
import traceback
from typing import Any

from backend.core.serializer import serialize_frame, SerializationContext


# Maximum steps captured to prevent infinite-loop runaway
_MAX_STEPS = 1000


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def trace_code(source: str, *, globals_dict: dict | None = None) -> dict:
    """
    Execute *source* under sys.settrace and collect execution steps.

    Returns
    -------
    {
        "steps": [ <TraceStep>, ... ],
        "error": null | { "type": str, "message": str, "lineno": int | null }
    }
    """
    # Validate syntax before running
    try:
        ast.parse(source)
    except SyntaxError as exc:
        return {
            "steps": [],
            "error": {
                "type": "SyntaxError",
                "message": str(exc),
                "lineno": exc.lineno,
            },
        }

    tracer = _Tracer(source)
    exec_globals = globals_dict or {}
    exec_globals.setdefault("__name__", "__main__")

    old_trace = sys.gettrace()
    sys.settrace(tracer._global_trace)
    try:
        exec(compile(source, "<user_code>", "exec"), exec_globals)  # noqa: S102
    except Exception as exc:
        tracer._error = {
            "type": type(exc).__name__,
            "message": str(exc),
            "lineno": _extract_lineno(exc),
            "traceback": traceback.format_exc(),
        }
    finally:
        sys.settrace(old_trace)

    return {
        "steps": tracer.steps,
        "error": tracer._error,
    }


# ---------------------------------------------------------------------------
# Internal tracer class
# ---------------------------------------------------------------------------

class _Tracer:
    def __init__(self, source: str) -> None:
        self.steps: list[dict] = []
        self._source = source
        self._source_lines = source.splitlines()
        self._error: dict | None = None
        self._ctx = SerializationContext()

    # ------------------------------------------------------------------
    # sys.settrace callbacks
    # ------------------------------------------------------------------

    def _global_trace(self, frame: Any, event: str, arg: Any):
        """Called for every new scope entered."""
        # Only trace user code (not stdlib / site-packages)
        if frame.f_code.co_filename != "<user_code>":
            return None
        return self._local_trace

    def _local_trace(self, frame: Any, event: str, arg: Any):
        """Called for every line/return/exception within traced scope."""
        if len(self.steps) >= _MAX_STEPS:
            return None  # stop tracing

        if event == "line":
            self._record(frame, event="line", return_value=None, exception=None)
        elif event == "return":
            self._record(frame, event="return", return_value=arg, exception=None)
        elif event == "exception":
            exc_type, exc_value, _ = arg
            self._record(
                frame, event="exception",
                return_value=None,
                exception={"type": exc_type.__name__, "message": str(exc_value)},
            )
        return self._local_trace

    # ------------------------------------------------------------------
    # Step builder
    # ------------------------------------------------------------------

    def _record(
        self,
        frame: Any,
        event: str,
        return_value: Any,
        exception: dict | None,
    ) -> None:
        lineno = frame.f_lineno
        line_src = (
            self._source_lines[lineno - 1].strip()
            if 0 < lineno <= len(self._source_lines)
            else ""
        )

        # Serialize locals; use a fresh context per step so IDs are consistent
        # within a step but ref nodes link within the same snapshot.
        step_ctx = SerializationContext()
        locals_snapshot = {
            name: val
            for name, val in frame.f_locals.items()
            if not name.startswith("__")
        }
        serialized_locals = serialize_frame(locals_snapshot)

        # Build reference graph edges: collect all (id -> id) pairs where two
        # variables share the same id (same object in memory).
        ref_edges = _build_ref_edges(locals_snapshot)

        step: dict = {
            "step": len(self.steps),
            "event": event,         # "line" | "return" | "exception"
            "lineno": lineno,
            "line_src": line_src,
            "scope": frame.f_code.co_name,
            "locals": serialized_locals,
            "ref_edges": ref_edges,
        }

        if event == "return":
            from backend.core.serializer import serialize
            step["return_value"] = serialize(return_value, ctx=step_ctx)

        if exception is not None:
            step["exception"] = exception

        self.steps.append(step)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _build_ref_edges(locals_dict: dict[str, Any]) -> list[dict]:
    """
    Build reference graph edges:

    1. Direct aliases  — two variables share the same id().
    2. Containment     — a variable's direct elements include another
                         variable's object (e.g. a.append(b)).
    3. Self-loops      — a variable directly contains itself.

    Returns a list of {"from": name, "to": name, "object_id": hex_id}.
    Edges are deduplicated (undirected for pairs, identity for self-loops).
    """
    # top-level id → [var_name, ...]
    top_ids: dict[int, list[str]] = {}
    for name, val in locals_dict.items():
        top_ids.setdefault(id(val), []).append(name)

    edges: list[dict] = []
    seen: set[tuple[str, str]] = set()

    def add_edge(from_name: str, to_name: str, oid_hex: str) -> None:
        # Use a canonical (sorted) key so A→B and B→A don't duplicate,
        # but keep self-loops as their own key.
        if from_name == to_name:
            key: tuple[str, str] = (from_name, from_name)
        else:
            key = (min(from_name, to_name), max(from_name, to_name))
        if key not in seen:
            seen.add(key)
            edges.append({"from": from_name, "to": to_name, "object_id": oid_hex})

    # 1. Direct aliases
    for oid, names in top_ids.items():
        if len(names) > 1:
            for i in range(len(names) - 1):
                add_edge(names[i], names[i + 1], hex(oid))

    # 2. Containment: var A's direct children include var B's object
    for from_name, val in locals_dict.items():
        for child_id in _direct_child_ids(val):
            if child_id in top_ids:
                for to_name in top_ids[child_id]:
                    add_edge(from_name, to_name, hex(child_id))

    return edges


def _direct_child_ids(obj: Any) -> set[int]:
    """Return id() of each direct child element of obj (depth = 1)."""
    result: set[int] = set()
    try:
        if isinstance(obj, (list, tuple)):
            for item in obj[:50]:
                result.add(id(item))
        elif isinstance(obj, dict):
            for v in list(obj.values())[:50]:
                result.add(id(v))
        elif isinstance(obj, (set, frozenset)):
            for item in list(obj)[:50]:
                result.add(id(item))
    except Exception:
        pass
    return result


def _extract_lineno(exc: Exception) -> int | None:
    tb = exc.__traceback__
    lineno = None
    while tb is not None:
        if tb.tb_frame.f_code.co_filename == "<user_code>":
            lineno = tb.tb_lineno
        tb = tb.tb_next
    return lineno
