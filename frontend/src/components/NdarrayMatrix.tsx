"use client";

import { useMemo } from "react";
import type { NdarrayNode } from "@/lib/types";

interface Props { node: NdarrayNode }

export default function NdarrayMatrix({ node }: Props) {
  const { shape, dtype, ndim, stats, nested, flat_sample, truncated } = node.value;

  const { min, max } = useMemo(() => {
    const s = stats as Record<string, number | string>;
    return {
      min: typeof s.min === "number" ? s.min : null,
      max: typeof s.max === "number" ? s.max : null,
    };
  }, [stats]);

  function heatColor(v: number | string | null): string {
    if (v === null || v === "NaN" || typeof v !== "number" || min === null || max === null) {
      return "bg-surface-700";
    }
    if (max === min) return "bg-sky-700";
    const t = (v - min) / (max - min); // 0..1
    // dark blue → bright cyan
    const r = Math.round(t * 56);
    const g = Math.round(100 + t * 155);
    const b = Math.round(180 + t * 75);
    return `rgb(${r},${g},${b})`;
  }

  return (
    <div className="rounded-lg border border-surface-600 overflow-hidden font-mono text-xs">
      {/* Header */}
      <div className="flex items-center gap-3 px-3 py-1.5 bg-surface-700 border-b border-surface-600">
        <span className="text-cyan-400 font-semibold">ndarray</span>
        <span className="text-gray-400">shape=({shape.join(", ")})</span>
        <span className="text-gray-500">dtype={dtype}</span>
        {typeof stats.mean === "number" && (
          <span className="text-gray-500">
            μ={Number(stats.mean).toFixed(3)} σ={Number(stats.std).toFixed(3)}
          </span>
        )}
        {truncated && <span className="text-amber-400">truncated</span>}
      </div>

      {/* 1-D: horizontal bar */}
      {ndim === 1 && (
        <div className="flex flex-wrap gap-0.5 p-2 max-h-20 overflow-auto">
          {flat_sample.map((v, i) => (
            <div
              key={i}
              title={String(v)}
              className="w-6 h-6 flex items-center justify-center text-[10px] rounded"
              style={{ background: typeof v === "number" && min !== null && max !== null
                ? `rgb(${Math.round(((v-min)/(max-min||1))*56)},${Math.round(100+((v-min)/(max-min||1))*155)},${Math.round(180+((v-min)/(max-min||1))*75)})`
                : "#21262d",
                color: "#f0f9ff"
              }}
            >
              {formatCell(v)}
            </div>
          ))}
        </div>
      )}

      {/* 2-D: grid */}
      {ndim === 2 && nested && (
        <div className="overflow-auto max-h-64 p-2">
          <table className="border-collapse">
            <thead>
              <tr>
                <th className="w-6 text-gray-600" />
                {Array.from({ length: (nested[0] as unknown[]).length }, (_, i) => (
                  <th key={i} className="px-1 text-gray-500 text-[10px]">{i}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(nested as (string | number | null)[][]).map((row, ri) => (
                <tr key={ri}>
                  <td className="pr-1 text-gray-600 text-[10px] text-right">{ri}</td>
                  {row.map((v, ci) => (
                    <td
                      key={ci}
                      title={String(v)}
                      className="w-8 h-6 text-center text-[10px] rounded m-0.5"
                      style={{
                        background: typeof v === "number" && min !== null && max !== null
                          ? `rgb(${Math.round(((v-min)/(max-min||1))*56)},${Math.round(100+((v-min)/(max-min||1))*155)},${Math.round(180+((v-min)/(max-min||1))*75)})`
                          : "#21262d",
                        color: "#f0f9ff"
                      }}
                    >
                      {formatCell(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* N-D fallback */}
      {ndim > 2 && (
        <div className="p-3 text-gray-400">
          {ndim}D array – showing flat sample:
          <div className="flex flex-wrap gap-1 mt-1">
            {flat_sample.slice(0, 30).map((v, i) => (
              <span key={i} className="text-sky-300">{formatCell(v)}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function formatCell(v: string | number | null): string {
  if (v === null) return "∅";
  if (v === "NaN") return "NaN";
  if (typeof v === "number") {
    if (Number.isInteger(v)) return String(v);
    return v.toFixed(2);
  }
  return String(v).slice(0, 5);
}
