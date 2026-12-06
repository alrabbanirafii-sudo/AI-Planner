"use client";

import React from "react";
import type { ClientProgressState } from "@/lib/sse-client";

interface ProgressBannerProps {
  progress: ClientProgressState | null;
  fallbackLabel?: string;
  compact?: boolean;
}

export function ProgressBanner({
  progress,
  fallbackLabel = "Memproses permintaan...",
  compact = false,
}: ProgressBannerProps) {
  const step = progress?.step ?? 1;
  const total = Math.max(progress?.total ?? 1, 1);
  const pct = Math.max(12, Math.min(100, Math.round((step / total) * 100)));
  const label = progress?.label || fallbackLabel;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-md border border-[var(--accent-text)]/35 bg-[var(--bg-canvas)] ${
        compact ? "px-3 py-2 space-y-1.5" : "px-3.5 py-2.5 space-y-2"
      }`}
    >
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="inline-flex items-center gap-2 font-medium text-[var(--text-primary)] min-w-0">
          <span
            className="w-2 h-2 rounded-full bg-[var(--accent)] motion-safe:animate-pulse shrink-0"
            aria-hidden="true"
          />
          <span className="truncate">{label}</span>
        </span>
        {progress && total > 1 && (
          <span className="font-mono text-[11px] font-semibold text-[var(--accent-text)] shrink-0">
            {step}/{total}
          </span>
        )}
      </div>

      <div
        className="w-full h-1.5 rounded-full bg-[var(--bg-surface-2)] overflow-hidden"
        aria-hidden="true"
      >
        <div
          className="h-full bg-[var(--accent)] transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
