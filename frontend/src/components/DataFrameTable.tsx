"use client";

import { useState, useMemo } from "react";
import type { DataFrameNode, SeriesNode } from "@/lib/types";
import { ArrowUp, ArrowDown, AlertTriangle } from "lucide-react";
import clsx from "clsx";

type Props = { node: DataFrameNode | SeriesNode };

export default function DataFrameTable({ node }: Props) {
  const isSeries = node.type === "series";

  // Normalise Series into DataFrame-like shape for unified rendering
  const { columns, index, data, dtypes, shape, truncated_rows, truncated_cols, stats } =
    useMemo(() => normalise(node), [node]);

  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const sortedRows = useMemo(() => {
    if (sortCol === null) return data;
    return [...data].sort((a, b) => {
      const av = a[sortCol];
      const bv = b[sortCol];
      if (av === null || av === "NaN") return 1;
      if (bv === null || bv === "NaN") return -1;
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [data, sortCol, sortDir]);

  function handleSort(i: number) {
    if (sortCol === i) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(i);
      setSortDir("asc");
    }
  }

  return (
    <div className="rounded-lg border border-surface-600 overflow-hidden text-xs font-mono">
      {/* Header bar */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-surface-700 border-b border-surface-600">
        <span className="text-emerald-400 font-semibold">
          {isSeries ? "Series" : "DataFrame"}
          <span className="text-gray-500 ml-2">
            {shape[0]} × {shape[1]}
          </span>
        </span>
        {(truncated_rows || truncated_cols) && (
          <span className="flex items-center gap-1 text-amber-400 text-xs">
            <AlertTriangle size={12} />
            {truncated_rows && `rows ≤ 50`}
            {truncated_rows && truncated_cols && " · "}
            {truncated_cols && `cols ≤ 30`}
          </span>
        )}
      </div>

      {/* Table */}
      <div className="overflow-auto max-h-64">
        <table className="w-full border-collapse">
          <thead>
            {/* dtype row */}
            <tr>
              <th className="px-2 py-0.5 text-left text-gray-600 bg-surface-800 sticky top-0 border-b border-surface-600">
                #
              </th>
              {columns.map((col, i) => (
                <th
                  key={i}
                  className="px-2 py-0.5 text-left bg-surface-800 sticky top-0 border-b border-surface-600"
                >
                  <div className="flex flex-col">
                    <button
                      onClick={() => handleSort(i)}
                      className="flex items-center gap-1 text-emerald-300 hover:text-emerald-100 text-left"
                    >
                      {col}
                      {sortCol === i
                        ? sortDir === "asc"
                          ? <ArrowUp size={10} />
                          : <ArrowDown size={10} />
                        : null}
                    </button>
                    <span className="text-gray-600 text-xs">{dtypes[col] ?? ""}</span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row, ri) => (
              <tr
                key={ri}
                className={clsx(
                  "border-b border-surface-700",
                  ri % 2 === 0 ? "bg-surface-900" : "bg-surface-800"
                )}
              >
                <td className="px-2 py-0.5 text-gray-600">{index[ri] ?? ri}</td>
                {row.map((cell, ci) => (
                  <td key={ci} className={clsx("px-2 py-0.5", cellColor(cell))}>
                    {cell === null ? <span className="text-gray-600">null</span>
                      : cell === "NaN" ? <span className="text-gray-500">NaN</span>
                      : String(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Stats footer (only numeric columns) */}
      {Object.keys(stats).length > 0 && (
        <details className="border-t border-surface-600">
          <summary className="px-3 py-1 text-gray-500 cursor-pointer hover:text-gray-300 text-xs">
            describe()
          </summary>
          <div className="overflow-auto max-h-40">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className="px-2 py-0.5 text-left text-gray-600 bg-surface-800 border-b border-surface-600">stat</th>
                  {Object.keys(stats).map((col) => (
                    <th key={col} className="px-2 py-0.5 text-left text-emerald-400 bg-surface-800 border-b border-surface-600">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {["count", "mean", "std", "min", "25%", "50%", "75%", "max"].map((stat) => (
                  <tr key={stat} className="border-b border-surface-700 bg-surface-900">
                    <td className="px-2 py-0.5 text-gray-500">{stat}</td>
                    {Object.keys(stats).map((col) => (
                      <td key={col} className="px-2 py-0.5 text-sky-300">
                        {formatStat(stats[col]?.[stat])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type NormShape = {
  columns: string[];
  index: (string | number)[];
  data: (string | number | null)[][];
  dtypes: Record<string, string>;
  shape: [number, number];
  truncated_rows: boolean;
  truncated_cols: boolean;
  stats: Record<string, Record<string, string | number | null>>;
};

function normalise(node: DataFrameNode | SeriesNode): NormShape {
  if (node.type === "dataframe") {
    return {
      columns:      node.value.columns,
      index:        node.value.index,
      data:         node.value.data,
      dtypes:       node.value.dtypes,
      shape:        node.value.shape,
      truncated_rows: node.truncated_rows,
      truncated_cols: node.truncated_cols,
      stats:        node.value.stats,
    };
  }
  // Series → single-column DataFrame
  const col = node.value.name ?? "value";
  return {
    columns: [col],
    index:   node.value.index,
    data:    node.value.values.map((v) => [v]),
    dtypes:  { [col]: node.value.dtype },
    shape:   [node.value.length, 1],
    truncated_rows: node.truncated,
    truncated_cols: false,
    stats:   {},
  };
}

function cellColor(v: string | number | null): string {
  if (v === null || v === "NaN") return "text-gray-600";
  if (typeof v === "number")      return "text-sky-300";
  return "text-gray-200";
}

function formatStat(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "number") return v.toFixed(3);
  return String(v);
}
