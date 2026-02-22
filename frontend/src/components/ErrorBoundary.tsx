"use client";

import { Component, type ReactNode } from "react";

interface Props { children: ReactNode; label?: string }
interface State { error: Error | null }

// Next.js throws this specific error internally when a dynamic({ ssr: false })
// component bails out of SSR.  We must NOT catch it – let Next.js handle it.
function isNextBailout(error: Error): boolean {
  return error.message?.includes("Bail out to client-side rendering");
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State | null {
    if (isNextBailout(error)) return null; // let Next.js handle it
    return { error };
  }

  componentDidCatch(error: Error) {
    if (isNextBailout(error)) throw error; // re-throw so Next.js can bail out
  }

  render() {
    if (this.state.error) {
      return (
        <div className="p-3 text-red-400 text-xs font-mono bg-red-950 rounded border border-red-800">
          <div className="font-bold mb-1">{this.props.label ?? "Component"} crash:</div>
          <div>{this.state.error.message}</div>
        </div>
      );
    }
    return this.props.children;
  }
}
