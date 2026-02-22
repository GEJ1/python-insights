"""
Python Insights – Object Serializer
====================================
Converts any Python object into a stable, frontend-ready JSON structure.

Schema contract
---------------
Every serialized node is a dict with at minimum:

    {
        "type":   str,   # see TYPE_* constants below
        "id":     str,   # hex(id(obj)) – used for reference deduplication
        "repr":   str,   # fallback human-readable string
        "value":  ...    # type-specific payload (see each handler)
    }

Reference deduplication
-----------------------
`SerializationContext` tracks every object by its `id()`.  When the same
object is encountered a second time the serializer emits a lightweight
``{"type": "ref", "id": "..."}`` node instead of re-serializing, which lets
the frontend render converging arrows in the memory graph.

Supported types
---------------
Primitive   → int, float, complex, bool, NoneType, str, bytes
Collection  → list, tuple, set, frozenset, dict
DS objects  → pandas.DataFrame, pandas.Series
Array       → numpy.ndarray
Generator   → generator, range
Custom      → any class instance (via __dict__ / __slots__)
Callable    → function, lambda, built-in
"""

from __future__ import annotations

import math
import types
from typing import Any

# ---------------------------------------------------------------------------
# Type tag constants (shared with the frontend)
# ---------------------------------------------------------------------------
TYPE_NONE = "none"
TYPE_BOOL = "bool"
TYPE_INT = "int"
TYPE_FLOAT = "float"
TYPE_COMPLEX = "complex"
TYPE_STR = "str"
TYPE_BYTES = "bytes"
TYPE_LIST = "list"
TYPE_TUPLE = "tuple"
TYPE_SET = "set"
TYPE_FROZENSET = "frozenset"
TYPE_DICT = "dict"
TYPE_DATAFRAME = "dataframe"
TYPE_SERIES = "series"
TYPE_NDARRAY = "ndarray"
TYPE_RANGE = "range"
TYPE_GENERATOR = "generator"
TYPE_FUNCTION = "function"
TYPE_CLASS = "class"
TYPE_INSTANCE = "instance"
TYPE_REF = "ref"          # already-seen object pointer
TYPE_UNKNOWN = "unknown"

# Maximum items serialized from any collection before truncation
_MAX_ITEMS = 100
# Maximum string length before truncation
_MAX_STR = 500
# Maximum DataFrame rows / columns shown
_MAX_DF_ROWS = 50
_MAX_DF_COLS = 30
# Maximum recursion depth
_MAX_DEPTH = 10


# ---------------------------------------------------------------------------
# Context – carries per-execution state
# ---------------------------------------------------------------------------
class SerializationContext:
    """
    Tracks seen objects so that circular / shared references are represented
    as ``{"type": "ref", "id": "..."}`` rather than infinite recursion.
    """

    def __init__(self) -> None:
        # id(obj) -> True  (we only need membership)
        self._seen: dict[int, bool] = {}

    def register(self, obj: Any) -> str:
        """Return the hex id and mark the object as seen."""
        oid = hex(id(obj))
        self._seen[id(obj)] = True
        return oid

    def is_seen(self, obj: Any) -> bool:
        return id(obj) in self._seen

    def reset(self) -> None:
        self._seen.clear()


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def serialize(obj: Any, *, ctx: SerializationContext | None = None, depth: int = 0) -> dict:
    """
    Serialize *obj* to a JSON-compatible dict.

    Parameters
    ----------
    obj:   The Python object to serialize.
    ctx:   Shared context for reference tracking across a whole frame.
           Created automatically if not supplied.
    depth: Current recursion depth (used internally).
    """
    if ctx is None:
        ctx = SerializationContext()
    return _dispatch(obj, ctx, depth)


def serialize_frame(frame_locals: dict[str, Any]) -> dict[str, dict]:
    """
    Serialize an entire frame's local namespace.

    Each top-level variable gets its own fresh context so that aliases
    (b = a) render as full nodes rather than ref stubs.  Circular
    references *within* a single variable still resolve to ref nodes.
    Reference edges between variables are built separately by
    _build_ref_edges in the tracer.
    """
    return {name: serialize(val) for name, val in frame_locals.items()}


# ---------------------------------------------------------------------------
# Internal dispatch
# ---------------------------------------------------------------------------

def _dispatch(obj: Any, ctx: SerializationContext, depth: int) -> dict:
    """Route *obj* to the appropriate serializer."""

    # --- depth guard ---
    if depth > _MAX_DEPTH:
        return {"type": TYPE_UNKNOWN, "id": hex(id(obj)), "repr": "... (max depth)"}

    # --- primitives that are compared by value, no reference tracking needed ---
    if obj is None:
        return {"type": TYPE_NONE, "id": "0x0", "repr": "None", "value": None}
    if isinstance(obj, bool):  # must come before int (bool subclasses int)
        return {"type": TYPE_BOOL, "id": hex(id(obj)), "repr": repr(obj), "value": obj}
    if isinstance(obj, int):
        return {"type": TYPE_INT, "id": hex(id(obj)), "repr": repr(obj), "value": obj}
    if isinstance(obj, float):
        return _serialize_float(obj)
    if isinstance(obj, complex):
        return {"type": TYPE_COMPLEX, "id": hex(id(obj)), "repr": repr(obj),
                "value": {"real": _safe_float(obj.real), "imag": _safe_float(obj.imag)}}
    if isinstance(obj, bytes):
        truncated = obj[:_MAX_STR]
        return {"type": TYPE_BYTES, "id": hex(id(obj)),
                "repr": repr(obj[:40]) + ("..." if len(obj) > 40 else ""),
                "value": list(truncated), "length": len(obj)}
    if isinstance(obj, str):
        return _serialize_str(obj)

    # --- reference tracking for container / mutable objects ---
    if ctx.is_seen(obj):
        return {"type": TYPE_REF, "id": hex(id(obj)),
                "repr": f"<ref to {type(obj).__name__} @ {hex(id(obj))}>"}

    # Modules: don't recurse into their namespaces
    if isinstance(obj, types.ModuleType):
        oid = ctx.register(obj)
        return {
            "type": TYPE_INSTANCE,
            "id": oid,
            "repr": repr(obj),
            "value": {"class": "module", "module": obj.__name__, "attrs": {}},
        }

    # Try optional heavy libraries before generic fallbacks
    result = _try_pandas(obj, ctx, depth)
    if result is not None:
        return result

    result = _try_numpy(obj, ctx, depth)
    if result is not None:
        return result

    # Standard containers
    if isinstance(obj, list):
        return _serialize_list(obj, ctx, depth)
    if isinstance(obj, tuple):
        return _serialize_tuple(obj, ctx, depth)
    if isinstance(obj, (set, frozenset)):
        return _serialize_set(obj, ctx, depth)
    if isinstance(obj, dict):
        return _serialize_dict(obj, ctx, depth)
    if isinstance(obj, range):
        return _serialize_range(obj, ctx)
    if isinstance(obj, types.GeneratorType):
        return _serialize_generator(obj, ctx)
    if callable(obj) and not isinstance(obj, type):
        return _serialize_callable(obj, ctx)
    if isinstance(obj, type):
        return _serialize_class(obj, ctx)

    # Generic class instance
    return _serialize_instance(obj, ctx, depth)


# ---------------------------------------------------------------------------
# Primitive serializers
# ---------------------------------------------------------------------------

def _serialize_float(obj: float) -> dict:
    if math.isnan(obj):
        value = "NaN"
    elif math.isinf(obj):
        value = "Infinity" if obj > 0 else "-Infinity"
    else:
        value = obj
    return {"type": TYPE_FLOAT, "id": hex(id(obj)), "repr": repr(obj), "value": value}


def _serialize_str(obj: str) -> dict:
    truncated = obj[:_MAX_STR]
    return {
        "type": TYPE_STR,
        "id": hex(id(obj)),
        "repr": repr(obj[:60]) + ("..." if len(obj) > 60 else ""),
        "value": truncated,
        "length": len(obj),
        "truncated": len(obj) > _MAX_STR,
    }


# ---------------------------------------------------------------------------
# Collection serializers
# ---------------------------------------------------------------------------

def _serialize_list(obj: list, ctx: SerializationContext, depth: int) -> dict:
    oid = ctx.register(obj)
    items = obj[:_MAX_ITEMS]
    return {
        "type": TYPE_LIST,
        "id": oid,
        "repr": _short_repr(obj),
        "value": [_dispatch(item, ctx, depth + 1) for item in items],
        "length": len(obj),
        "truncated": len(obj) > _MAX_ITEMS,
    }


def _serialize_tuple(obj: tuple, ctx: SerializationContext, depth: int) -> dict:
    oid = ctx.register(obj)
    items = obj[:_MAX_ITEMS]
    return {
        "type": TYPE_TUPLE,
        "id": oid,
        "repr": _short_repr(obj),
        "value": [_dispatch(item, ctx, depth + 1) for item in items],
        "length": len(obj),
        "truncated": len(obj) > _MAX_ITEMS,
    }


def _serialize_set(obj: set | frozenset, ctx: SerializationContext, depth: int) -> dict:
    tag = TYPE_FROZENSET if isinstance(obj, frozenset) else TYPE_SET
    oid = ctx.register(obj)
    items = list(obj)[:_MAX_ITEMS]
    return {
        "type": tag,
        "id": oid,
        "repr": _short_repr(obj),
        "value": [_dispatch(item, ctx, depth + 1) for item in items],
        "length": len(obj),
        "truncated": len(obj) > _MAX_ITEMS,
    }


def _serialize_dict(obj: dict, ctx: SerializationContext, depth: int) -> dict:
    oid = ctx.register(obj)
    keys = list(obj.keys())[:_MAX_ITEMS]
    return {
        "type": TYPE_DICT,
        "id": oid,
        "repr": _short_repr(obj),
        "value": [
            {
                "key": _dispatch(k, ctx, depth + 1),
                "val": _dispatch(obj[k], ctx, depth + 1),
            }
            for k in keys
        ],
        "length": len(obj),
        "truncated": len(obj) > _MAX_ITEMS,
    }


def _serialize_range(obj: range, ctx: SerializationContext) -> dict:
    oid = ctx.register(obj)
    return {
        "type": TYPE_RANGE,
        "id": oid,
        "repr": repr(obj),
        "value": {"start": obj.start, "stop": obj.stop, "step": obj.step},
        "length": len(obj),
    }


def _serialize_generator(obj: types.GeneratorType, ctx: SerializationContext) -> dict:
    oid = ctx.register(obj)
    return {
        "type": TYPE_GENERATOR,
        "id": oid,
        "repr": repr(obj),
        # Generators are lazy; we don't consume them to avoid side effects
        "value": None,
        "note": "Generator object – values not consumed to preserve state.",
    }


def _serialize_callable(obj: Any, ctx: SerializationContext) -> dict:
    oid = ctx.register(obj)
    name = getattr(obj, "__name__", None) or getattr(obj, "__qualname__", repr(obj))
    module = getattr(obj, "__module__", None)
    doc = (obj.__doc__ or "").strip().splitlines()[0][:120] if obj.__doc__ else None
    return {
        "type": TYPE_FUNCTION,
        "id": oid,
        "repr": repr(obj),
        "value": {"name": name, "module": module, "doc": doc},
    }


def _serialize_class(obj: type, ctx: SerializationContext) -> dict:
    oid = ctx.register(obj)
    return {
        "type": TYPE_CLASS,
        "id": oid,
        "repr": repr(obj),
        "value": {
            "name": obj.__name__,
            "module": getattr(obj, "__module__", None),
            "bases": [b.__name__ for b in obj.__bases__],
        },
    }


def _serialize_instance(obj: Any, ctx: SerializationContext, depth: int) -> dict:
    oid = ctx.register(obj)
    cls = type(obj)

    # Gather attributes from __dict__ or __slots__
    attrs: dict[str, Any] = {}
    if hasattr(obj, "__dict__"):
        attrs.update(obj.__dict__)
    elif hasattr(cls, "__slots__"):
        for slot in cls.__slots__:
            try:
                attrs[slot] = getattr(obj, slot)
            except AttributeError:
                pass

    # Filter out dunder attributes to keep output clean
    public_attrs = {k: v for k, v in attrs.items() if not k.startswith("__")}

    return {
        "type": TYPE_INSTANCE,
        "id": oid,
        "repr": _safe_repr(obj),
        "value": {
            "class": cls.__name__,
            "module": getattr(cls, "__module__", None),
            "attrs": {
                k: _dispatch(v, ctx, depth + 1)
                for k, v in list(public_attrs.items())[:_MAX_ITEMS]
            },
        },
    }


# ---------------------------------------------------------------------------
# pandas serializers
# ---------------------------------------------------------------------------

def _try_pandas(obj: Any, ctx: SerializationContext, depth: int) -> dict | None:
    """Return a serialized node if *obj* is a pandas object, else None."""
    try:
        import pandas as pd  # type: ignore
    except ImportError:
        return None

    if isinstance(obj, pd.DataFrame):
        return _serialize_dataframe(obj, ctx)
    if isinstance(obj, pd.Series):
        return _serialize_series(obj, ctx)
    return None


def _serialize_dataframe(df: Any, ctx: "SerializationContext") -> dict:
    import pandas as pd  # type: ignore

    oid = ctx.register(df)
    rows, cols = df.shape

    # Slice to limits
    df_slice = df.iloc[:_MAX_DF_ROWS, :_MAX_DF_COLS]

    # Convert dtypes to JSON-safe strings
    dtypes = {str(col): str(dtype) for col, dtype in df.dtypes.items()}

    # Convert index
    index = _index_to_list(df_slice.index)

    # Convert column headers
    columns = [str(c) for c in df_slice.columns.tolist()]

    # Convert data cell by cell so NaN/Inf become JSON-safe strings
    data = []
    for _, row in df_slice.iterrows():
        data.append([_cell_to_json(v) for v in row])

    # Descriptive statistics for numeric columns
    stats: dict = {}
    try:
        desc = df.describe(include="all").to_dict()
        stats = {
            str(col): {k: _cell_to_json(v) for k, v in col_stats.items()}
            for col, col_stats in desc.items()
        }
    except Exception:
        pass

    return {
        "type": TYPE_DATAFRAME,
        "id": oid,
        "repr": f"DataFrame({rows}×{cols})",
        "value": {
            "shape": [rows, cols],
            "columns": columns,
            "dtypes": dtypes,
            "index": index,
            "data": data,
            "stats": stats,
        },
        "truncated_rows": rows > _MAX_DF_ROWS,
        "truncated_cols": cols > _MAX_DF_COLS,
    }


def _serialize_series(s: Any, ctx: "SerializationContext") -> dict:
    oid = ctx.register(s)
    length = len(s)
    s_slice = s.iloc[:_MAX_DF_ROWS]

    index = _index_to_list(s_slice.index)
    values = [_cell_to_json(v) for v in s_slice.tolist()]

    return {
        "type": TYPE_SERIES,
        "id": oid,
        "repr": f"Series(name={s.name!r}, len={length}, dtype={s.dtype})",
        "value": {
            "name": str(s.name) if s.name is not None else None,
            "dtype": str(s.dtype),
            "length": length,
            "index": index,
            "values": values,
        },
        "truncated": length > _MAX_DF_ROWS,
    }


# ---------------------------------------------------------------------------
# numpy serializers
# ---------------------------------------------------------------------------

def _try_numpy(obj: Any, ctx: SerializationContext, depth: int) -> dict | None:
    """Return a serialized node if *obj* is a numpy array, else None."""
    try:
        import numpy as np  # type: ignore
    except ImportError:
        return None

    if isinstance(obj, np.ndarray):
        return _serialize_ndarray(obj, ctx)
    # numpy scalars
    if isinstance(obj, np.generic):
        py_val = obj.item()
        node = _dispatch(py_val, ctx, depth)
        node["repr"] = f"np.{type(obj).__name__}({py_val!r})"
        return node
    return None


def _serialize_ndarray(arr: Any, ctx: "SerializationContext") -> dict:
    import numpy as np  # type: ignore

    oid = ctx.register(arr)
    shape = list(arr.shape)
    dtype = str(arr.dtype)
    ndim = arr.ndim
    size = arr.size

    # Flatten to at most _MAX_ITEMS for display; keep shape info
    flat = arr.flat
    sample = [_cell_to_json(v.item() if hasattr(v, "item") else v)
              for i, v in enumerate(flat) if i < _MAX_ITEMS]

    # For 1-D and 2-D arrays provide a nested list view
    nested: list | None = None
    if ndim == 1 and size <= _MAX_ITEMS:
        nested = sample
    elif ndim == 2 and shape[0] * shape[1] <= _MAX_ITEMS:
        nested = []
        row_data = arr.tolist()
        for row in row_data:
            nested.append([_cell_to_json(v) for v in row])

    # Basic statistics for numeric dtypes
    stats: dict = {}
    if np.issubdtype(arr.dtype, np.number):
        try:
            stats = {
                "min": _cell_to_json(float(arr.min())),
                "max": _cell_to_json(float(arr.max())),
                "mean": _cell_to_json(float(arr.mean())),
                "std": _cell_to_json(float(arr.std())),
            }
        except Exception:
            pass

    return {
        "type": TYPE_NDARRAY,
        "id": oid,
        "repr": f"ndarray(shape={shape}, dtype={dtype})",
        "value": {
            "shape": shape,
            "dtype": dtype,
            "ndim": ndim,
            "size": size,
            "flat_sample": sample,
            "nested": nested,
            "stats": stats,
        },
        "truncated": size > _MAX_ITEMS,
    }


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _cell_to_json(v: Any) -> Any:
    """Convert a single cell value (from pandas/numpy) to a JSON-safe type."""
    if v is None:
        return None
    try:
        import math as _math
        import numpy as np  # type: ignore

        if isinstance(v, float) and _math.isnan(v):
            return "NaN"
        if isinstance(v, float) and _math.isinf(v):
            return "Infinity" if v > 0 else "-Infinity"
        if isinstance(v, np.integer):
            return int(v)
        if isinstance(v, np.floating):
            f = float(v)
            if _math.isnan(f):
                return "NaN"
            if _math.isinf(f):
                return "Infinity" if f > 0 else "-Infinity"
            return f
        if isinstance(v, np.bool_):
            return bool(v)
    except ImportError:
        pass
    if isinstance(v, (int, float, bool, str)):
        return v
    return str(v)


def _index_to_list(index: Any) -> list:
    """Convert a pandas Index to a JSON-safe list."""
    try:
        return [_cell_to_json(v) for v in index.tolist()]
    except Exception:
        return list(range(len(index)))


def _short_repr(obj: Any, limit: int = 80) -> str:
    r = _safe_repr(obj)
    return r[:limit] + "..." if len(r) > limit else r


def _safe_repr(obj: Any) -> str:
    try:
        return repr(obj)
    except Exception:
        return f"<{type(obj).__name__} (repr failed)>"


def _safe_float(v: float) -> float | str:
    """Convert a float to a JSON-safe value (handles NaN and Infinity)."""
    if math.isnan(v):
        return "NaN"
    if math.isinf(v):
        return "Infinity" if v > 0 else "-Infinity"
    return v
