import type { TraceStep, ExecutionError } from "./types";

const WS_URL =
  process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:8000";

// ---------------------------------------------------------------------------
// WebSocket execution client
// ---------------------------------------------------------------------------

export type OnStepFn  = (step: TraceStep, sessionId: string) => void;
export type OnDoneFn  = (sessionId: string, error: ExecutionError | null, total: number) => void;
export type OnErrorFn = (detail: string) => void;

/**
 * Execute *source* code via the backend WebSocket endpoint.
 * Steps are streamed incrementally via `onStep`.
 *
 * Returns a cancel() function that closes the socket early.
 */
export function execute(
  source: string,
  {
    sessionId,
    onStep,
    onDone,
    onError,
  }: {
    sessionId?: string | null;
    onStep:  OnStepFn;
    onDone:  OnDoneFn;
    onError: OnErrorFn;
  }
): () => void {
  const ws = new WebSocket(`${WS_URL}/execute/ws`);
  let closed = false;

  ws.onopen = () => {
    ws.send(JSON.stringify({ source, session_id: sessionId ?? null }));
  };

  ws.onmessage = (ev) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(ev.data as string);
    } catch {
      return;
    }

    switch (msg.event) {
      case "session":
        // session_id confirmed – nothing to do here; it arrives again in "done"
        break;
      case "step":
        onStep(msg.data as TraceStep, msg.session_id as string ?? "");
        break;
      case "done":
        onDone(
          msg.session_id as string ?? "",
          (msg.error as ExecutionError | null) ?? null,
          (msg.total_steps as number) ?? 0
        );
        ws.close();
        break;
      case "error":
        onError(msg.detail as string ?? "Unknown error");
        ws.close();
        break;
    }
  };

  ws.onerror = () => {
    if (!closed) onError("WebSocket connection error");
  };

  return () => {
    closed = true;
    ws.close();
  };
}

// ---------------------------------------------------------------------------
// Diff helpers for the AI Insights panel
// ---------------------------------------------------------------------------

export type VarDiff =
  | { kind: "added";   name: string; node: unknown }
  | { kind: "removed"; name: string }
  | { kind: "changed"; name: string; prev: unknown; next: unknown };

/**
 * Compute what changed in `locals` between two consecutive steps.
 */
export function diffLocals(
  prev: Record<string, unknown> | null,
  next: Record<string, unknown>
): VarDiff[] {
  const diffs: VarDiff[] = [];

  // Added or changed
  for (const name of Object.keys(next)) {
    if (!prev || !(name in prev)) {
      diffs.push({ kind: "added", name, node: next[name] });
    } else {
      const ps = JSON.stringify(prev[name]);
      const ns = JSON.stringify(next[name]);
      if (ps !== ns) {
        diffs.push({ kind: "changed", name, prev: prev[name], next: next[name] });
      }
    }
  }

  // Removed
  if (prev) {
    for (const name of Object.keys(prev)) {
      if (!(name in next)) {
        diffs.push({ kind: "removed", name });
      }
    }
  }

  return diffs;
}
