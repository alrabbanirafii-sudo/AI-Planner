"use client";

import React from "react";
import { CheckIcon } from "@/components/Icons";

export type BundleStepState =
  | "skipped"
  | "pending"
  | "running"
  | "done"
  | "error";

export interface BundlePipelineSteps {
  flow: BundleStepState;
  designSpec: BundleStepState;
  tasks: BundleStepState;
}

interface ContextBundleBarProps {
  projectId: string;
  latestPrdVersion: number;
  designVersionsQuery?: string;
  flowReady: boolean;
  flowOutdated: boolean;
  designSpecReady: boolean;
  designSpecOutdated: boolean;
  tasksReady: boolean;
  tasksCount: number;
  hasGithubRepo: boolean;
  isRunning: boolean;
  isAnyBusy: boolean;
  isEnrichingTasks: boolean;
  steps: BundlePipelineSteps | null;
  onRunAll: () => void;
  onOpenGitHubKickoff: () => void;
  onSelectTab: (tab: "flow" | "design" | "tasks") => void;
}

function StepChip({
  label,
  ready,
  outdated,
  stepState,
  extra,
  onClick,
}: {
  label: string;
  ready: boolean;
  outdated: boolean;
  stepState: BundleStepState | undefined;
  extra?: string;
  onClick: () => void;
}) {
  let stateLabel = "Belum";
  let classes =
    "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]";
  let dot: React.ReactNode = null;

  if (stepState === "running") {
    stateLabel = "Menyusun...";
    classes =
      "border-[var(--accent-text)]/50 bg-[var(--accent-soft)] text-[var(--accent-text)]";
    dot = (
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse shrink-0"
      />
    );
  } else if (stepState === "error") {
    stateLabel = "Gagal";
    classes =
      "border-[var(--danger)]/50 bg-[var(--danger-soft)] text-[var(--danger)]";
  } else if (ready && !outdated) {
    stateLabel = extra ? `Siap (${extra})` : "Siap";
    classes =
      "border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success)]";
    dot = <CheckIcon className="w-3 h-3 shrink-0" />;
  } else if (outdated) {
    stateLabel = "Perlu sync";
    classes =
      "border-[var(--warning)]/40 bg-[var(--warning-soft)] text-[var(--warning)]";
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 min-h-[28px] px-2.5 rounded-full border text-[11px] font-medium whitespace-nowrap transition-colors ${classes}`}
    >
      {dot}
      <span>{label}:</span>
      <span className="font-semibold">{stateLabel}</span>
    </button>
  );
}

export function ContextBundleBar({
  projectId,
  latestPrdVersion,
  designVersionsQuery = "",
  flowReady,
  flowOutdated,
  designSpecReady,
  designSpecOutdated,
  tasksReady,
  tasksCount,
  hasGithubRepo,
  isRunning,
  isAnyBusy,
  isEnrichingTasks,
  steps,
  onRunAll,
  onOpenGitHubKickoff,
  onSelectTab,
}: ContextBundleBarProps) {
  const flowFresh = flowReady && !flowOutdated;
  const specFresh = designSpecReady && !designSpecOutdated;
  const allReady = flowFresh && specFresh && tasksReady;

  if (allReady && !isRunning && hasGithubRepo) {
    return null;
  }

  const missingLabels: string[] = [];
  if (!flowFresh) missingLabels.push("Flow");
  if (!specFresh) missingLabels.push("UX Brief");
  if (!tasksReady) missingLabels.push("Tasks");

  const zipUrl = `/api/projects/${projectId}/export?format=zip&version=${latestPrdVersion}${
    designVersionsQuery
      ? `&designVersions=${encodeURIComponent(designVersionsQuery)}`
      : ""
  }`;

  if (allReady && !isRunning && !hasGithubRepo) {
    return (
      <section
        aria-label="Paket konteks siap"
        className="rounded-lg border border-[var(--success)]/35 bg-[var(--success-soft)] px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
      >
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--success)]">
              <CheckIcon className="w-4 h-4 shrink-0" />
              Semua Paket Konteks Siap!
            </span>
            {isEnrichingTasks && (
              <span className="text-[11px] font-medium text-[var(--accent-text)]">
                Memperkaya detail prompt task...
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            PRD v{latestPrdVersion}, App Flow, UX Brief, dan {tasksCount} Tasks sudah lengkap.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={zipUrl}
            className="inline-flex items-center min-h-[38px] px-3.5 rounded-md text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] whitespace-nowrap"
          >
            Unduh ZIP
          </a>
          <button
            type="button"
            onClick={onOpenGitHubKickoff}
            className="min-h-[38px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] whitespace-nowrap"
          >
            Buat Repo GitHub & Folder Lokal
          </button>
        </div>
      </section>
    );
  }

  const ctaLabel = isRunning
    ? "Menyiapkan Paket..."
    : missingLabels.length === 3
    ? "Siapkan Semua Paket (Flow + UX Brief + Tasks)"
    : `Lengkapi Paket (${missingLabels.join(" + ")})`;

  return (
    <section
      aria-label="Siapkan semua paket konteks"
      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <span className="text-xs font-bold text-[var(--text-primary)] mr-1 whitespace-nowrap">
          Paket Konteks:
        </span>
        <StepChip
          label="App Flow"
          ready={flowReady}
          outdated={flowOutdated}
          stepState={steps?.flow}
          onClick={() => onSelectTab("flow")}
        />
        <StepChip
          label="UX Brief"
          ready={designSpecReady}
          outdated={designSpecOutdated}
          stepState={steps?.designSpec}
          onClick={() => onSelectTab("design")}
        />
        <StepChip
          label="Task Benchmark"
          ready={tasksReady}
          outdated={false}
          extra={tasksCount > 0 ? String(tasksCount) : undefined}
          stepState={steps?.tasks}
          onClick={() => onSelectTab("tasks")}
        />
      </div>

      <button
        type="button"
        disabled={isAnyBusy}
        onClick={onRunAll}
        className="min-h-[38px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap shrink-0"
      >
        {ctaLabel}
      </button>
    </section>
  );
}
