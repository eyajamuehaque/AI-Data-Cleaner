"use client";

import { Component, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

/** Keeps a rendering bug in the tool from taking down the whole page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false };

  static getDerivedStateFromError() {
    return { error: true };
  }

  componentDidCatch() {
    // Intentionally no logging of details: errors may include file names or metadata.
  }

  render() {
    if (this.state.error) {
      return (
        <div role="alert" className="mx-auto max-w-xl rounded-2xl border border-border bg-surface p-6 text-center shadow-md">
          <AlertTriangle className="mx-auto h-6 w-6 text-warning" aria-hidden />
          <p className="mt-3 font-medium">Something went wrong in the image tool.</p>
          <p className="mt-1 text-[13.5px] text-muted">Your images were never uploaded. Reload the page to start again.</p>
          <button type="button" onClick={() => location.reload()} className="mt-4 rounded-xl bg-accent px-4 py-2 text-[14px] font-medium text-accent-fg">
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
