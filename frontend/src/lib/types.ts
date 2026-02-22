// ──────────────────────────────────────────────────────────────────────────
// Python Insights – TypeScript types
// Mirrors every JSON schema produced by backend/core/serializer.py
// ──────────────────────────────────────────────────────────────────────────

// ---------------------------------------------------------------------------
// Primitive nodes
// ---------------------------------------------------------------------------
export interface NoneNode   { type: "none";      id: string; repr: string; value: null }
export interface BoolNode   { type: "bool";      id: string; repr: string; value: boolean }
export interface IntNode    { type: "int";       id: string; repr: string; value: number }
export interface FloatNode  { type: "float";     id: string; repr: string; value: number | "NaN" | "Infinity" | "-Infinity" }
export interface ComplexNode{ type: "complex";   id: string; repr: string; value: { real: number; imag: number } }
export interface StrNode    { type: "str";       id: string; repr: string; value: string; length: number; truncated: boolean }
export interface BytesNode  { type: "bytes";     id: string; repr: string; value: number[]; length: number }

// ---------------------------------------------------------------------------
// Collection nodes
// ---------------------------------------------------------------------------
export interface ListNode {
  type: "list"; id: string; repr: string;
  value: SerializedNode[]; length: number; truncated: boolean
}
export interface TupleNode {
  type: "tuple"; id: string; repr: string;
  value: SerializedNode[]; length: number; truncated: boolean
}
export interface SetNode {
  type: "set" | "frozenset"; id: string; repr: string;
  value: SerializedNode[]; length: number; truncated: boolean
}
export interface DictNode {
  type: "dict"; id: string; repr: string;
  value: { key: SerializedNode; val: SerializedNode }[];
  length: number; truncated: boolean
}
export interface RangeNode {
  type: "range"; id: string; repr: string;
  value: { start: number; stop: number; step: number }; length: number
}

// ---------------------------------------------------------------------------
// Callable / type nodes
// ---------------------------------------------------------------------------
export interface GeneratorNode {
  type: "generator"; id: string; repr: string;
  value: null; note: string
}
export interface FunctionNode {
  type: "function"; id: string; repr: string;
  value: { name: string; module: string | null; doc: string | null }
}
export interface ClassNode {
  type: "class"; id: string; repr: string;
  value: { name: string; module: string | null; bases: string[] }
}
export interface InstanceNode {
  type: "instance"; id: string; repr: string;
  value: { class: string; module: string | null; attrs: Record<string, SerializedNode> }
}

// ---------------------------------------------------------------------------
// Data Science nodes
// ---------------------------------------------------------------------------
export interface DataFrameNode {
  type: "dataframe"; id: string; repr: string;
  value: {
    shape: [number, number];
    columns: string[];
    dtypes: Record<string, string>;
    index: (string | number)[];
    data: (string | number | null)[][];
    stats: Record<string, Record<string, string | number | null>>;
  };
  truncated_rows: boolean;
  truncated_cols: boolean;
}
export interface SeriesNode {
  type: "series"; id: string; repr: string;
  value: {
    name: string | null;
    dtype: string;
    length: number;
    index: (string | number)[];
    values: (string | number | null)[];
  };
  truncated: boolean;
}
export interface NdarrayNode {
  type: "ndarray"; id: string; repr: string;
  value: {
    shape: number[];
    dtype: string;
    ndim: number;
    size: number;
    flat_sample: (string | number | null)[];
    nested: (string | number | null)[] | (string | number | null)[][] | null;
    stats: { min: number | string; max: number | string; mean: number | string; std: number | string } | Record<string, never>;
  };
  truncated: boolean;
}

// ---------------------------------------------------------------------------
// Reference / unknown
// ---------------------------------------------------------------------------
export interface RefNode     { type: "ref";     id: string; repr: string }
export interface UnknownNode { type: "unknown"; id: string; repr: string }

// ---------------------------------------------------------------------------
// Discriminated union
// ---------------------------------------------------------------------------
export type SerializedNode =
  | NoneNode | BoolNode | IntNode | FloatNode | ComplexNode
  | StrNode | BytesNode
  | ListNode | TupleNode | SetNode | DictNode | RangeNode
  | GeneratorNode | FunctionNode | ClassNode | InstanceNode
  | DataFrameNode | SeriesNode | NdarrayNode
  | RefNode | UnknownNode;

// ---------------------------------------------------------------------------
// Trace step
// ---------------------------------------------------------------------------
export interface RefEdge {
  from: string;
  to: string;
  object_id: string;
}

export interface TraceStep {
  step: number;
  event: "line" | "return" | "exception";
  lineno: number;
  line_src: string;
  scope: string;
  locals: Record<string, SerializedNode>;
  ref_edges: RefEdge[];
  return_value?: SerializedNode;
  exception?: { type: string; message: string };
}

// ---------------------------------------------------------------------------
// Execution result
// ---------------------------------------------------------------------------
export interface ExecutionError {
  type: string;
  message: string;
  lineno?: number | null;
  traceback?: string | null;
}

export interface ExecutionResult {
  session_id: string;
  steps: TraceStep[];
  error: ExecutionError | null;
  total_steps: number;
}
