"use client";

import { useRef } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import { Play, Loader2 } from "lucide-react";

interface Props {
  value: string;
  onChange: (v: string) => void;
  onRun: () => void;
  running: boolean;
}

const MONACO_OPTIONS = {
  minimap:              { enabled: false },
  fontSize:             14,
  lineHeight:           22,
  fontFamily:           "'JetBrains Mono', 'Fira Code', monospace",
  scrollBeyondLastLine: false,
  renderLineHighlight:  "gutter" as const,
  overviewRulerLanes:   0,
  automaticLayout:      true,   // Monaco will resize when its container resizes
  tabSize:              4,
  insertSpaces:         true,
  wordWrap:             "on" as const,
};

export default function CodeEditor({ value, onChange, onRun, running }: Props) {
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, onRun);
  };

  return (
    /* Outer: flex column, fills the grid cell given by page.tsx */
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>

      {/* Toolbar */}
      <div
        className="flex items-center justify-between px-3 bg-surface-800 border-b border-surface-600"
        style={{ height: 41, flexShrink: 0 }}
      >
        <span className="text-gray-400 text-xs font-mono">main.py</span>
        <button
          onClick={onRun}
          disabled={running}
          className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors"
        >
          {running
            ? <Loader2 size={14} className="animate-spin" />
            : <Play size={14} fill="currentColor" />}
          {running ? "Running…" : "Run"}
        </button>
      </div>

      {/*
       * Monaco wrapper.
       * - position: relative  → required so Monaco's internal absolutely-
       *                         positioned divs are contained here
       * - flex: 1             → fill all remaining height after toolbar
       * - overflow: hidden    → clip any Monaco overflow
       */}
      <div style={{ position: "relative", flex: 1, overflow: "hidden" }}>
        <Editor
          height="100%"
          defaultLanguage="python"
          value={value}
          onChange={(v) => onChange(v ?? "")}
          onMount={handleMount}
          options={MONACO_OPTIONS}
          theme="vs-dark"
          loading={
            <div className="flex items-center justify-center h-full text-gray-500 text-sm">
              Cargando editor…
            </div>
          }
        />
      </div>
    </div>
  );
}
