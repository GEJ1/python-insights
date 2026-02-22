"use client";

import { useMemo, useCallback } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  type Node,
  type Edge,
  useNodesState,
  useEdgesState,
  type NodeTypes,
} from "@xyflow/react";
// CSS is imported globally in app/globals.css
import dagre from "dagre";
import type { TraceStep, SerializedNode } from "@/lib/types";

// ---------------------------------------------------------------------------
// Type → color mapping
// ---------------------------------------------------------------------------
const TYPE_BG: Record<string, string> = {
  none: "#374151", bool: "#713f12", int: "#0c4a6e", float: "#0c4a6e",
  complex: "#083344", str: "#14532d", bytes: "#134e4a",
  list: "#7c2d12", tuple: "#7c2d12", set: "#78350f", frozenset: "#78350f",
  dict: "#4a1d96",
  dataframe: "#064e3b", series: "#064e3b", ndarray: "#083344",
  function: "#831843", class: "#831843", instance: "#7f1d1d",
  generator: "#1f2937", ref: "#3b0764", unknown: "#1f2937",
};
const TYPE_BORDER: Record<string, string> = {
  none: "#6b7280", bool: "#d97706", int: "#38bdf8", float: "#7dd3fc",
  complex: "#67e8f9", str: "#4ade80", bytes: "#2dd4bf",
  list: "#fb923c", tuple: "#fb923c", set: "#fbbf24", frozenset: "#fbbf24",
  dict: "#a78bfa",
  dataframe: "#34d399", series: "#34d399", ndarray: "#22d3ee",
  function: "#f472b6", class: "#f472b6", instance: "#f87171",
  generator: "#6b7280", ref: "#c084fc", unknown: "#6b7280",
};

// ---------------------------------------------------------------------------
// Custom node component
// ---------------------------------------------------------------------------
function VarNode({ data }: { data: { label: string; type: string; repr: string } }) {
  const bg     = TYPE_BG[data.type]     ?? "#1f2937";
  const border = TYPE_BORDER[data.type] ?? "#6b7280";
  return (
    <div
      style={{ background: bg, borderColor: border }}
      className="rounded-lg border-2 px-3 py-2 text-xs font-mono min-w-[80px] max-w-[160px]"
    >
      <Handle type="target" position={Position.Left} style={{ background: border }} />
      <div className="text-gray-200 font-semibold truncate">{data.label}</div>
      <div style={{ color: border }} className="truncate text-[10px]">{data.type}</div>
      <div className="text-gray-400 truncate text-[10px] mt-0.5">{data.repr}</div>
      <Handle type="source" position={Position.Right} style={{ background: border }} />
    </div>
  );
}

const nodeTypes: NodeTypes = { var: VarNode };

// ---------------------------------------------------------------------------
// Dagre layout helper
// ---------------------------------------------------------------------------
function layoutNodes(nodes: Node[], edges: Edge[]): Node[] {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 40, ranksep: 80 });

  const W = 160, H = 64;
  nodes.forEach((n) => g.setNode(n.id, { width: W, height: H }));
  edges.forEach((e) => g.setEdge(e.source, e.target));
  dagre.layout(g);

  return nodes.map((n) => {
    const pos = g.node(n.id);
    return { ...n, position: { x: pos.x - W / 2, y: pos.y - H / 2 } };
  });
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
interface Props { step: TraceStep | null }

export default function MemoryGraph({ step }: Props) {
  const { rawNodes, rawEdges } = useMemo(() => {
    if (!step) return { rawNodes: [], rawEdges: [] };

    const rn: Node[] = Object.entries(step.locals).map(([name, node]) => ({
      id:   name,
      type: "var",
      position: { x: 0, y: 0 },
      data: {
        label: name,
        type:  node.type,
        repr:  shortRepr(node),
      },
    }));

    const re: Edge[] = step.ref_edges.map((e, i) => ({
      id:           `ref-${i}`,
      source:       e.from,
      target:       e.to,
      label:        "→ same object",
      animated:     true,
      style:        { stroke: "#c084fc" },
      labelStyle:   { fill: "#c084fc", fontSize: 10 },
      labelBgStyle: { fill: "#0d1117" },
    }));

    return { rawNodes: rn, rawEdges: re };
  }, [step]);

  const laid = useMemo(
    () => layoutNodes(rawNodes, rawEdges),
    [rawNodes, rawEdges]
  );

  const [nodes, , onNodesChange] = useNodesState(laid);
  const [edges, , onEdgesChange] = useEdgesState(rawEdges);

  // Re-sync when step changes
  const syncedNodes = laid.length > 0 ? laid : nodes;

  if (!step || Object.keys(step.locals).length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-gray-600 text-sm">
        No objects to graph
      </div>
    );
  }

  return (
    <ReactFlow
      nodes={syncedNodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      nodeTypes={nodeTypes}
      fitView
      fitViewOptions={{ padding: 0.3 }}
      className="bg-surface-900"
      proOptions={{ hideAttribution: true }}
      panActivationKeyCode={null}
    >
      <Background color="#21262d" gap={20} />
      <Controls className="[&>button]:bg-surface-700 [&>button]:border-surface-600 [&>button]:text-gray-300" />
      <MiniMap
        nodeColor={(n) => TYPE_BG[(n.data as { type: string }).type] ?? "#1f2937"}
        maskColor="rgba(13,17,23,0.7)"
        style={{ background: "#161b22", border: "1px solid #30363d", borderRadius: 6 }}
      />
    </ReactFlow>
  );
}

function shortRepr(node: SerializedNode): string {
  const r = node.repr;
  return r.length > 40 ? r.slice(0, 40) + "…" : r;
}
