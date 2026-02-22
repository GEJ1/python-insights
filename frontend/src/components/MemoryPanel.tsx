"use client";

import type { TraceStep } from "@/lib/types";
import NodeRenderer from "./NodeRenderer";
import { Package } from "lucide-react";
import clsx from "clsx";

interface Props {
  step: TraceStep | null;
  prevStep: TraceStep | null;
}

// Types that changed compared to previous step get a highlight
function hasChanged(
  name: string,
  step: TraceStep,
  prevStep: TraceStep | null
): "added" | "changed" | null {
  if (!prevStep) return "added";
  if (!(name in prevStep.locals)) return "added";
  const prev = JSON.stringify(prevStep.locals[name]);
  const next = JSON.stringify(step.locals[name]);
  return prev !== next ? "changed" : null;
}

export default function MemoryPanel({ step, prevStep }: Props) {
  if (!step) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-600 gap-2">
        <Package size={32} strokeWidth={1} />
        <span className="text-sm">Run code to inspect variables</span>
      </div>
    );
  }

  const vars = Object.entries(step.locals);

  if (vars.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-gray-600 text-sm">
        No variables in scope yet
      </div>
    );
  }

  return (
    <div className="overflow-auto h-full p-3 space-y-2">
      {vars.map(([name, node]) => {
        const delta = hasChanged(name, step, prevStep);
        return (
          <div
            key={name}
            className={clsx(
              "rounded-lg border p-2.5 transition-colors",
              delta === "added"   && "border-green-700 bg-green-950/30",
              delta === "changed" && "border-yellow-700 bg-yellow-950/30",
              !delta              && "border-surface-600 bg-surface-800"
            )}
          >
            {/* Variable name + type badge */}
            <div className="flex items-center gap-2 mb-1.5">
              <span className="font-mono font-semibold text-sm text-gray-100">{name}</span>
              <span className="font-mono text-xs text-gray-500 px-1 py-0.5 rounded bg-surface-700">
                {node.type}
              </span>
              {delta === "added"   && <span className="text-green-500 text-xs">new</span>}
              {delta === "changed" && <span className="text-yellow-500 text-xs">changed</span>}
              <span className="ml-auto font-mono text-[10px] text-gray-700" title="memory address">
                {node.id.slice(0, 12)}
              </span>
            </div>
            {/* Value */}
            <div className="ml-1">
              <NodeRenderer node={node} depth={0} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
