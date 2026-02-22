"use client";

import { useState } from "react";
import type { SerializedNode } from "@/lib/types";
import { ChevronRight, ChevronDown } from "lucide-react";
import DataFrameTable from "./DataFrameTable";
import NdarrayMatrix from "./NdarrayMatrix";

// ---------------------------------------------------------------------------
// Color tokens per type group
// ---------------------------------------------------------------------------
const TYPE_COLORS: Record<string, string> = {
  none:      "text-gray-500",
  bool:      "text-yellow-400",
  int:       "text-sky-400",
  float:     "text-sky-300",
  complex:   "text-sky-200",
  str:       "text-green-400",
  bytes:     "text-teal-400",
  list:      "text-orange-400",
  tuple:     "text-orange-300",
  set:       "text-amber-400",
  frozenset: "text-amber-300",
  dict:      "text-violet-400",
  range:     "text-lime-400",
  generator: "text-gray-400",
  function:  "text-pink-400",
  class:     "text-pink-300",
  instance:  "text-rose-400",
  dataframe: "text-emerald-400",
  series:    "text-emerald-300",
  ndarray:   "text-cyan-400",
  ref:       "text-purple-400",
  unknown:   "text-gray-500",
};

function Tag({ node }: { node: SerializedNode }) {
  const color = TYPE_COLORS[node.type] ?? "text-gray-400";
  return (
    <span className={`font-mono text-xs px-1 py-0.5 rounded bg-surface-700 ${color}`}>
      {node.type}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Main renderer
// ---------------------------------------------------------------------------
interface Props {
  node: SerializedNode;
  depth?: number;
}

export default function NodeRenderer({ node, depth = 0 }: Props) {
  if (depth > 6) return <span className="text-gray-500 text-xs">…</span>;

  switch (node.type) {
    // ── primitives ────────────────────────────────────────────────────────
    case "none":
      return <span className="text-gray-500 font-mono text-sm">None</span>;

    case "bool":
      return (
        <span className={`font-mono text-sm ${node.value ? "text-yellow-400" : "text-red-400"}`}>
          {node.value ? "True" : "False"}
        </span>
      );

    case "int":
      return <span className="text-sky-400 font-mono text-sm">{node.value}</span>;

    case "float":
      return (
        <span className="text-sky-300 font-mono text-sm">
          {String(node.value)}
        </span>
      );

    case "complex":
      return (
        <span className="text-sky-200 font-mono text-sm">
          {node.value.real}+{node.value.imag}j
        </span>
      );

    case "str":
      return (
        <span className="text-green-400 font-mono text-sm break-all">
          &quot;{node.value.length > 80 ? node.value.slice(0, 80) + "…" : node.value}&quot;
          {node.truncated && <span className="text-gray-500 ml-1">[{node.length} chars]</span>}
        </span>
      );

    case "bytes":
      return (
        <span className="text-teal-400 font-mono text-sm">
          b&quot;{node.value.slice(0, 20).map(b => `\\x${b.toString(16).padStart(2, "0")}`).join("")}&quot;
          {node.length > 20 && <span className="text-gray-500 ml-1">[{node.length} bytes]</span>}
        </span>
      );

    case "range":
      return (
        <span className="text-lime-400 font-mono text-sm">
          range({node.value.start}, {node.value.stop}, {node.value.step})
        </span>
      );

    case "generator":
      return <span className="text-gray-400 font-mono text-sm">&lt;generator&gt;</span>;

    case "function":
      return (
        <span className="text-pink-400 font-mono text-sm">
          ƒ {node.value.name}
          {node.value.doc && (
            <span className="text-gray-500 ml-1 text-xs">— {node.value.doc}</span>
          )}
        </span>
      );

    case "class":
      return (
        <span className="text-pink-300 font-mono text-sm">
          class {node.value.name}
          {node.value.bases.length > 0 && (
            <span className="text-gray-500">({node.value.bases.join(", ")})</span>
          )}
        </span>
      );

    case "ref":
      return (
        <span className="text-purple-400 font-mono text-sm" title={node.id}>
          → ref {node.id.slice(0, 10)}…
        </span>
      );

    case "unknown":
      return <span className="text-gray-500 font-mono text-sm">{node.repr}</span>;

    // ── collections ───────────────────────────────────────────────────────
    case "list":
    case "tuple":
    case "set":
    case "frozenset":
      return <CollectionNode node={node} depth={depth} />;

    case "dict":
      return <DictNode node={node} depth={depth} />;

    case "instance":
      return <InstanceNode node={node} depth={depth} />;

    // ── data science ──────────────────────────────────────────────────────
    case "dataframe":
      return <DataFrameTable node={node} />;

    case "series":
      return <DataFrameTable node={node} />;

    case "ndarray":
      return <NdarrayMatrix node={node} />;

    default:
      return (
        <span className="text-gray-400 font-mono text-sm">{(node as SerializedNode).repr}</span>
      );
  }
}

// ---------------------------------------------------------------------------
// Collection (list / tuple / set / frozenset)
// ---------------------------------------------------------------------------
function CollectionNode({
  node,
  depth,
}: {
  node: Extract<SerializedNode, { type: "list" | "tuple" | "set" | "frozenset" }>;
  depth: number;
}) {
  const [open, setOpen] = useState(depth === 0);
  const brackets = node.type === "list" ? ["[", "]"]
    : node.type === "tuple"     ? ["(", ")"]
    : ["{", "}"];
  const color = TYPE_COLORS[node.type];

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className={`font-mono text-sm ${color} hover:opacity-80`}
      >
        {brackets[0]}…{brackets[1]}
        <span className="text-gray-500 ml-1 text-xs">{node.length} items</span>
      </button>
    );
  }

  return (
    <div className="text-sm font-mono">
      <button
        onClick={() => setOpen(false)}
        className={`${color} hover:opacity-80 flex items-center gap-0.5`}
      >
        <ChevronDown size={12} />
        {brackets[0]}
      </button>
      <div className="ml-4 border-l border-surface-600 pl-3 space-y-0.5">
        {node.value.map((item, i) => (
          <div key={i} className="flex items-start gap-2">
            <span className="text-gray-600 text-xs w-5 shrink-0 text-right">{i}</span>
            <NodeRenderer node={item} depth={depth + 1} />
          </div>
        ))}
        {node.truncated && (
          <div className="text-gray-500 text-xs">… {node.length - node.value.length} more</div>
        )}
      </div>
      <span className={color}>{brackets[1]}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dict
// ---------------------------------------------------------------------------
function DictNode({
  node,
  depth,
}: {
  node: Extract<SerializedNode, { type: "dict" }>;
  depth: number;
}) {
  const [open, setOpen] = useState(depth === 0);
  const color = TYPE_COLORS.dict;

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className={`font-mono text-sm ${color} hover:opacity-80`}
      >
        {"{"}…{"}"}
        <span className="text-gray-500 ml-1 text-xs">{node.length} keys</span>
      </button>
    );
  }

  return (
    <div className="text-sm font-mono">
      <button
        onClick={() => setOpen(false)}
        className={`${color} hover:opacity-80 flex items-center gap-0.5`}
      >
        <ChevronDown size={12} />{"{"}
      </button>
      <div className="ml-4 border-l border-surface-600 pl-3 space-y-1">
        {node.value.map(({ key, val }, i) => (
          <div key={i} className="flex items-start gap-2">
            <NodeRenderer node={key} depth={depth + 1} />
            <span className="text-gray-500">:</span>
            <NodeRenderer node={val} depth={depth + 1} />
          </div>
        ))}
        {node.truncated && (
          <div className="text-gray-500 text-xs">… {node.length - node.value.length} more</div>
        )}
      </div>
      <span className={color}>{"}"}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Instance
// ---------------------------------------------------------------------------
function InstanceNode({
  node,
  depth,
}: {
  node: Extract<SerializedNode, { type: "instance" }>;
  depth: number;
}) {
  const [open, setOpen] = useState(false);
  const attrs = Object.entries(node.value.attrs);

  return (
    <div className="text-sm font-mono">
      <button
        onClick={() => setOpen((o) => !o)}
        className="text-rose-400 hover:opacity-80 flex items-center gap-0.5"
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        {node.value.class}(…)
      </button>
      {open && (
        <div className="ml-4 border-l border-surface-600 pl-3 space-y-1">
          {attrs.map(([k, v]) => (
            <div key={k} className="flex items-start gap-2">
              <span className="text-gray-400">{k}</span>
              <span className="text-gray-500">=</span>
              <NodeRenderer node={v} depth={depth + 1} />
            </div>
          ))}
          {attrs.length === 0 && <span className="text-gray-500">no attributes</span>}
        </div>
      )}
    </div>
  );
}
