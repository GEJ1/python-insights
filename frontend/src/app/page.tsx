"use client";

import { useState, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import type { TraceStep, ExecutionError } from "@/lib/types";
import { execute } from "@/lib/api";
import TimeTravel from "@/components/TimeTravel";
import MemoryPanel from "@/components/MemoryPanel";
import AIInsightsPanel from "@/components/AIInsightsPanel";
import { GitBranch, MemoryStick, AlertCircle, X } from "lucide-react";
import clsx from "clsx";
import ErrorBoundary from "@/components/ErrorBoundary";

const CodeEditor  = dynamic(() => import("@/components/CodeEditor"),  { ssr: false });
const MemoryGraph = dynamic(() => import("@/components/MemoryGraph"), { ssr: false });

const DEFAULT_CODE = `# Python Insights – editá este código y presioná Run!
a = [1, 2, 3]
b = a           # mismo objeto → flecha en el grafo
b.append(4)

y = "hola"
z = {"k": 99}
`;

type RightTab = "memory" | "graph";

export default function Page() {
  const [source,       setSource]       = useState(DEFAULT_CODE);
  const [steps,        setSteps]        = useState<TraceStep[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [running,      setRunning]      = useState(false);
  const [error,        setError]        = useState<ExecutionError | null>(null);
  const [sessionId,    setSessionId]    = useState<string | null>(null);
  const [rightTab,     setRightTab]     = useState<RightTab>("memory");

  const cancelRef = useRef<(() => void) | null>(null);

  const currentStep = steps[currentIndex] ?? null;
  const prevStep    = currentIndex > 0 ? steps[currentIndex - 1] : null;

  const handleRun = useCallback(() => {
    cancelRef.current?.();
    setRunning(true);
    setError(null);
    setSteps([]);
    setCurrentIndex(0);

    const collected: TraceStep[] = [];

    cancelRef.current = execute(source, {
      sessionId,
      onStep(step, sid) {
        collected.push(step);
        setSteps([...collected]);
        setCurrentIndex(collected.length - 1);
        if (sid) setSessionId(sid);
      },
      onDone(sid, err) {
        if (sid) setSessionId(sid);
        if (err) setError(err);
        setRunning(false);
      },
      onError(detail) {
        setError({ type: "ConnectionError", message: detail });
        setRunning(false);
      },
    });
  }, [source, sessionId]);

  return (
    /*
     * Root: CSS grid with explicit rows.
     * Row 1: header      (auto)
     * Row 2: error       (auto, only when visible)
     * Row 3: workspace   (1fr – takes all remaining space)
     * Row 4: time-travel (auto)
     * Row 5: ai insights (auto)
     */
    <div
      className="bg-surface-900 text-gray-100"
      style={{
        display: "grid",
        gridTemplateRows: "auto auto 1fr auto auto",
        height: "100vh",
        overflow: "hidden",
      }}
    >
      {/* ── Row 1: Header ── */}
      <header className="flex items-center gap-3 px-4 py-2 bg-surface-800 border-b border-surface-600">
        <span className="text-2xl select-none">🐍</span>
        <span className="font-bold text-lg tracking-tight">Python Insights</span>
        <span className="text-gray-600 text-xs ml-1">v0.1 MVP</span>
        {sessionId && (
          <span className="ml-4 text-[10px] font-mono text-gray-600">
            session: {sessionId.slice(0, 8)}…
          </span>
        )}
      </header>

      {/* ── Row 2: Error banner ── */}
      {error ? (
        <div className="flex items-start gap-3 px-4 py-2.5 bg-red-950 border-b border-red-800 text-red-300 text-sm">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <div className="flex-1 font-mono">
            <span className="font-bold">{error.type}</span>
            {error.lineno && <span className="text-red-400 ml-2">line {error.lineno}</span>}
            <span className="text-red-400 ml-2">— {error.message}</span>
          </div>
          <button onClick={() => setError(null)}>
            <X size={14} className="text-red-500 hover:text-red-300" />
          </button>
        </div>
      ) : <div />}

      {/* ── Row 3: Main workspace (2 columns, fills remaining height) ── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", overflow: "hidden" }}>

        {/* Left: Editor */}
        <div
          className="border-r border-surface-600"
          style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}
        >
          <ErrorBoundary label="CodeEditor">
            <CodeEditor
              value={source}
              onChange={setSource}
              onRun={handleRun}
              running={running}
            />
          </ErrorBoundary>
        </div>

        {/* Right: Memory panel / graph */}
        <div style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {/* Tabs */}
          <div className="flex border-b border-surface-600 bg-surface-800 shrink-0">
            <TabButton
              icon={<MemoryStick size={14} />}
              label="Variables"
              active={rightTab === "memory"}
              onClick={() => setRightTab("memory")}
            />
            <TabButton
              icon={<GitBranch size={14} />}
              label="Memory Graph"
              active={rightTab === "graph"}
              onClick={() => setRightTab("graph")}
            />
            {steps.length > 0 && (
              <span className="ml-auto flex items-center pr-3 text-xs text-gray-600 font-mono">
                {steps.length} steps
              </span>
            )}
          </div>

          {/* Content */}
          <div style={{ flex: 1, overflow: "hidden" }}>
            <ErrorBoundary label="Panel">
              {rightTab === "memory"
                ? <MemoryPanel step={currentStep} prevStep={prevStep} />
                : <MemoryGraph step={currentStep} />}
            </ErrorBoundary>
          </div>
        </div>
      </div>

      {/* ── Row 4: Time-Travel ── */}
      <TimeTravel
        steps={steps}
        currentIndex={currentIndex}
        onChange={setCurrentIndex}
      />

      {/* ── Row 5: AI Insights ── */}
      <AIInsightsPanel step={currentStep} prevStep={prevStep} />
    </div>
  );
}

function TabButton({
  icon, label, active, onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        "flex items-center gap-1.5 px-4 py-2 text-sm border-b-2 transition-colors",
        active
          ? "border-sky-500 text-sky-400 bg-surface-900"
          : "border-transparent text-gray-500 hover:text-gray-300 hover:bg-surface-700"
      )}
    >
      {icon}
      {label}
    </button>
  );
}
