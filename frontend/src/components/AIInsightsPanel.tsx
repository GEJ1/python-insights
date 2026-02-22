"use client";

import { useMemo, useState } from "react";
import type { TraceStep } from "@/lib/types";
import { diffLocals, type VarDiff } from "@/lib/api";
import { BrainCircuit, ChevronDown, ChevronRight, Plus, Minus, RefreshCw } from "lucide-react";
import clsx from "clsx";

interface Props {
  step: TraceStep | null;
  prevStep: TraceStep | null;
}

export default function AIInsightsPanel({ step, prevStep }: Props) {
  const [open, setOpen] = useState(true);

  const diffs = useMemo<VarDiff[]>(() => {
    if (!step) return [];
    return diffLocals(
      prevStep ? (prevStep.locals as Record<string, unknown>) : null,
      step.locals as Record<string, unknown>
    );
  }, [step, prevStep]);

  return (
    <div className="border-t border-surface-600 bg-surface-800">
      {/* Collapsible header */}
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 w-full px-4 py-2 text-sm text-gray-300 hover:bg-surface-700 transition-colors"
      >
        <BrainCircuit size={16} className="text-sky-400" />
        <span className="font-semibold">AI Insights</span>
        <span className="text-gray-600 text-xs ml-1">— memory diff</span>
        <span className="ml-auto">{open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</span>
      </button>

      {open && (
        <div className="px-4 py-3 text-xs font-mono space-y-1.5 max-h-40 overflow-auto">
          {!step && (
            <p className="text-gray-600">Run code to see insights.</p>
          )}
          {step && diffs.length === 0 && (
            <p className="text-gray-600">No changes in this step.</p>
          )}

          {diffs.map((d, i) => (
            <DiffRow key={i} diff={d} />
          ))}

          {/* Placeholder for future LLM explanation */}
          {step && (
            <div className="mt-2 pt-2 border-t border-surface-600 text-gray-600 flex items-center gap-1">
              <BrainCircuit size={12} className="text-sky-600" />
              <span>
                Set <code className="text-sky-500">NEXT_PUBLIC_AI_ENABLED=true</code> to enable
                LLM explanations per step.
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DiffRow({ diff }: { diff: VarDiff }) {
  switch (diff.kind) {
    case "added":
      return (
        <div className="flex items-center gap-2 text-green-400">
          <Plus size={11} />
          <span className="font-semibold">{diff.name}</span>
          <span className="text-gray-500">created</span>
        </div>
      );
    case "removed":
      return (
        <div className="flex items-center gap-2 text-red-400">
          <Minus size={11} />
          <span className="font-semibold">{diff.name}</span>
          <span className="text-gray-500">deleted</span>
        </div>
      );
    case "changed":
      return (
        <div className="flex items-center gap-2 text-yellow-400">
          <RefreshCw size={11} />
          <span className="font-semibold">{diff.name}</span>
          <span className="text-gray-500">mutated</span>
        </div>
      );
  }
}
