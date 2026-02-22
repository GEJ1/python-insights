"use client";

import { useEffect, useCallback } from "react";
import type { TraceStep } from "@/lib/types";
import { SkipBack, SkipForward, ChevronLeft, ChevronRight } from "lucide-react";
import clsx from "clsx";

interface Props {
  steps: TraceStep[];
  currentIndex: number;
  onChange: (index: number) => void;
}

const EVENT_COLORS = {
  line:      "bg-sky-900 text-sky-300 border-sky-700",
  return:    "bg-green-900 text-green-300 border-green-700",
  exception: "bg-red-900 text-red-300 border-red-700",
} as const;

export default function TimeTravel({ steps, currentIndex, onChange }: Props) {
  const total = steps.length;
  const step  = steps[currentIndex] ?? null;

  const goTo = useCallback(
    (i: number) => onChange(Math.max(0, Math.min(total - 1, i))),
    [onChange, total]
  );

  // Keyboard navigation
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Don't intercept when focus is inside the editor
      if ((e.target as HTMLElement)?.closest(".monaco-editor")) return;
      if (e.key === "ArrowLeft")  { e.preventDefault(); goTo(currentIndex - 1); }
      if (e.key === "ArrowRight") { e.preventDefault(); goTo(currentIndex + 1); }
      if (e.key === "Home")       { e.preventDefault(); goTo(0); }
      if (e.key === "End")        { e.preventDefault(); goTo(total - 1); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [currentIndex, goTo, total]);

  if (total === 0) {
    return (
      <div className="flex items-center justify-center h-full text-gray-600 text-sm">
        No steps yet
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 px-4 py-2 bg-surface-800 border-t border-surface-600">
      {/* Step metadata */}
      {step && (
        <div className="flex items-center gap-3 text-xs font-mono">
          <span
            className={clsx(
              "px-2 py-0.5 rounded border text-xs font-semibold",
              EVENT_COLORS[step.event]
            )}
          >
            {step.event}
          </span>
          <span className="text-gray-400">
            line <span className="text-gray-200">{step.lineno}</span>
          </span>
          <span className="text-gray-400">
            scope: <span className="text-gray-200">{step.scope}</span>
          </span>
          {step.exception && (
            <span className="text-red-400">
              {step.exception.type}: {step.exception.message}
            </span>
          )}
          <code className="ml-auto text-gray-300 truncate max-w-xs">{step.line_src}</code>
        </div>
      )}

      {/* Slider + controls */}
      <div className="flex items-center gap-3">
        {/* Buttons */}
        <button
          onClick={() => goTo(0)}
          disabled={currentIndex === 0}
          className="text-gray-400 hover:text-gray-200 disabled:opacity-30"
          title="First step (Home)"
        >
          <SkipBack size={16} />
        </button>
        <button
          onClick={() => goTo(currentIndex - 1)}
          disabled={currentIndex === 0}
          className="text-gray-400 hover:text-gray-200 disabled:opacity-30"
          title="Previous step (←)"
        >
          <ChevronLeft size={16} />
        </button>

        {/* Slider */}
        <input
          type="range"
          min={0}
          max={total - 1}
          value={currentIndex}
          onChange={(e) => goTo(Number(e.target.value))}
          className="flex-1 accent-sky-500 cursor-pointer"
        />

        <button
          onClick={() => goTo(currentIndex + 1)}
          disabled={currentIndex === total - 1}
          className="text-gray-400 hover:text-gray-200 disabled:opacity-30"
          title="Next step (→)"
        >
          <ChevronRight size={16} />
        </button>
        <button
          onClick={() => goTo(total - 1)}
          disabled={currentIndex === total - 1}
          className="text-gray-400 hover:text-gray-200 disabled:opacity-30"
          title="Last step (End)"
        >
          <SkipForward size={16} />
        </button>

        {/* Counter */}
        <span className="text-gray-500 text-xs font-mono w-20 text-right shrink-0">
          {currentIndex + 1} / {total}
        </span>
      </div>
    </div>
  );
}
