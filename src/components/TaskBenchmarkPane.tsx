"use client";

import React, { useMemo, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { CheckIcon, ChevronDownIcon } from "@/components/Icons";
import { ProgressBanner } from "@/components/ProgressBanner";
import { buildAgentKickoffPrompt } from "@/lib/prompt-export";
import type { ClientProgressState } from "@/lib/sse-client";
import type {
  DesignScreen,
  PlannerPrdVersion,
  PlannerProject,
  PlannerTask,
  ProjectDesignSpecVersion,
  ProjectFlowVersion,
  TaskComplexity,
  TaskStatus,
} from "@/types/planner";

interface TaskBenchmarkPaneProps {
  project: PlannerProject;
  latestPrd?: PlannerPrdVersion;
  latestFlow?: ProjectFlowVersion;
  latestDesignSpec?: ProjectDesignSpecVersion;
  designs?: DesignScreen[];
  designVersionsQuery?: string;
  tasks: PlannerTask[];
  preferredAgent: string;
  hasPrd: boolean;
  isGenerating: boolean;
  generationProgress?: ClientProgressState | null;
  isEnriching?: boolean;
  enrichProgress?: ClientProgressState | null;
  onGenerateTasks: () => void;
  onEnrichSingleTask?: (taskId: string) => Promise<void>;
  onUpdateTask: (
    taskId: string,
    patch: { status?: TaskStatus; notes?: string; antigravityPrompt?: string }
  ) => Promise<void>;
}

const COMPLEXITY_META: Record<
  TaskComplexity,
  { label: string; style: string }
> = {
  low: {
    label: "LOW",
    style:
      "bg-[var(--success-soft)] text-[var(--success)] border border-[var(--success)]/30",
  },
  medium: {
    label: "MEDIUM",
    style:
      "bg-[var(--warning-soft)] text-[var(--warning)] border border-[var(--warning)]/30",
  },
  high: {
    label: "HIGH",
    style:
      "bg-[var(--danger-soft)] text-[var(--danger)] border border-[var(--danger)]/30",
  },
};

const STATUS_OPTIONS: Array<{ value: TaskStatus; label: string }> = [
  { value: "todo", label: "Belum" },
  { value: "in_progress", label: "Jalan" },
  { value: "done", label: "Selesai" },
  { value: "failed", label: "Gagal" },
];

const KANBAN_COLUMNS: Array<{ status: TaskStatus; title: string }> = [
  { status: "todo", title: "Belum Mulai" },
  { status: "in_progress", title: "Dikerjakan" },
  { status: "done", title: "Selesai" },
  { status: "failed", title: "Gagal" },
];

export function TaskBenchmarkPane({
  project,
  latestPrd,
  latestFlow,
  latestDesignSpec,
  designs,
  designVersionsQuery = "",
  tasks,
  preferredAgent,
  hasPrd,
  isGenerating,
  generationProgress = null,
  isEnriching = false,
  enrichProgress = null,
  onGenerateTasks,
  onEnrichSingleTask,
  onUpdateTask,
}: TaskBenchmarkPaneProps) {
  const projectId = project.id;
  const [viewMode, setViewMode] = useState<"list" | "kanban">("list");
  const [statusFilter, setStatusFilter] = useState<"all" | TaskStatus>("all");
  const [complexityFilter, setComplexityFilter] = useState<
    "all" | TaskComplexity
  >("all");
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [expandedDetails, setExpandedDetails] = useState<
    Record<string, boolean>
  >({});
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);
  const [enrichingTaskId, setEnrichingTaskId] = useState<string | null>(null);

  const onboardingPrompt = useMemo(
    () =>
      buildAgentKickoffPrompt(project, latestPrd, tasks, preferredAgent, {
        latestFlow,
        latestDesignSpec,
        designs,
      }),
    [project, latestPrd, tasks, preferredAgent, latestFlow, latestDesignSpec, designs]
  );

  const doneCount = tasks.filter((t) => t.status === "done").length;
  const progressPct =
    tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (viewMode === "list" && statusFilter !== "all" && t.status !== statusFilter)
        return false;
      if (complexityFilter !== "all" && t.complexity !== complexityFilter)
        return false;
      return true;
    });
  }, [tasks, viewMode, statusFilter, complexityFilter]);

  const groupedPhases = useMemo(() => {
    const map = new Map<
      number,
      { phaseNumber: number; phaseTitle: string; items: PlannerTask[] }
    >();
    for (const task of filteredTasks) {
      const existing = map.get(task.phaseNumber);
      if (existing) {
        existing.items.push(task);
      } else {
        map.set(task.phaseNumber, {
          phaseNumber: task.phaseNumber,
          phaseTitle: task.phaseTitle,
          items: [task],
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => a.phaseNumber - b.phaseNumber
    );
  }, [filteredTasks]);

  const handleStatusChange = async (taskId: string, nextStatus: TaskStatus) => {
    setSavingTaskId(taskId);
    try {
      await onUpdateTask(taskId, { status: nextStatus });
    } finally {
      setSavingTaskId(null);
    }
  };

  const handleEnrichOne = async (taskId: string) => {
    if (!onEnrichSingleTask) return;
    setEnrichingTaskId(taskId);
    try {
      await onEnrichSingleTask(taskId);
    } finally {
      setEnrichingTaskId(null);
    }
  };

  if (tasks.length === 0) {
    return (
      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center space-y-4">
        <div className="max-w-md mx-auto space-y-1.5">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Belum ada Task Benchmark
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {hasPrd
              ? `Pecah PRD menjadi task bertahap lengkap dengan rekomendasi model & prompt ${preferredAgent}.`
              : "Susun PRD terlebih dahulu sebelum memecahnya menjadi task."}
          </p>
        </div>
        {hasPrd && (
          <div className="space-y-3 max-w-md mx-auto">
            <button
              type="button"
              disabled={isGenerating}
              onClick={onGenerateTasks}
              className="min-h-[42px] px-5 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {isGenerating ? "Menyusun Task..." : "Generate Task Benchmark"}
            </button>
            {isGenerating && (
              <div className="text-left">
                <ProgressBanner
                  progress={generationProgress}
                  fallbackLabel="Menyusun struktur fase & Task Benchmark..."
                  compact
                />
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Compact Toolbar */}
      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold text-[var(--text-primary)]">
              {doneCount}/{tasks.length} selesai ({progressPct}%)
            </span>
            <div
              className="w-28 sm:w-40 h-2 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] overflow-hidden"
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Persentase penyelesaian task"
            >
              <div
                className="h-full bg-[var(--accent)] transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnboardingOpen((v) => !v)}
              aria-expanded={onboardingOpen}
              className={`min-h-[38px] px-3 rounded-md text-xs font-medium border transition-colors ${
                onboardingOpen
                  ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Langkah 0: Onboarding
            </button>
            <a
              href={`/api/projects/${projectId}/export?format=zip${
                latestPrd ? `&version=${latestPrd.versionNumber}` : ""
              }${
                designVersionsQuery
                  ? `&designVersions=${encodeURIComponent(designVersionsQuery)}`
                  : ""
              }`}
              className="inline-flex items-center min-h-[38px] px-3 rounded-md text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
            >
              Unduh ZIP
            </a>
            <button
              type="button"
              disabled={isGenerating}
              onClick={onGenerateTasks}
              className="min-h-[38px] px-3.5 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {isGenerating ? "Menyusun..." : "Susun Ulang"}
            </button>
          </div>
        </div>

        {(isGenerating || isEnriching) && (
          <ProgressBanner
            progress={isGenerating ? generationProgress : enrichProgress}
            fallbackLabel={
              isGenerating
                ? "Menyusun struktur fase & prioritas Task Benchmark..."
                : "Memperkaya prompt detail Antigravity per fase secara paralel..."
            }
            compact
          />
        )}

        {/* Filter & View Switcher Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center gap-3">
            {viewMode === "list" && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="task-filter-status"
                  className="text-xs font-medium text-[var(--text-muted)]"
                >
                  Status
                </label>
                <select
                  id="task-filter-status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as "all" | TaskStatus)
                  }
                  className="py-2 px-2.5 rounded text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                >
                  <option value="all">Semua</option>
                  <option value="todo">Belum</option>
                  <option value="in_progress">Berjalan</option>
                  <option value="done">Selesai</option>
                  <option value="failed">Gagal</option>
                </select>
              </div>
            )}

            <div className="flex items-center gap-2">
              <label
                htmlFor="task-filter-complexity"
                className="text-xs font-medium text-[var(--text-muted)]"
              >
                Level
              </label>
              <select
                id="task-filter-complexity"
                value={complexityFilter}
                onChange={(e) =>
                  setComplexityFilter(e.target.value as "all" | TaskComplexity)
                }
                className="py-2 px-2.5 rounded text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
              >
                <option value="all">Semua</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>

          <div
            role="radiogroup"
            aria-label="Mode tampilan task"
            className="inline-flex p-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
          >
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === "list"}
              onClick={() => setViewMode("list")}
              className={`min-h-[40px] sm:min-h-[32px] px-3 rounded text-xs font-medium transition-colors ${
                viewMode === "list"
                  ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Daftar
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === "kanban"}
              onClick={() => setViewMode("kanban")}
              className={`min-h-[40px] sm:min-h-[32px] px-3 rounded text-xs font-medium transition-colors ${
                viewMode === "kanban"
                  ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Kanban
            </button>
          </div>
        </div>

        {/* Optional Step 0 Drawer */}
        {onboardingOpen && (
          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--accent-text)]">
                Langkah 0: Onboarding Folder (opsional sekali setelah ekstrak ZIP)
              </span>
              <CopyButton
                text={onboardingPrompt}
                label="Salin Prompt Langkah 0"
                variant="primary"
              />
            </div>
            <pre className="p-3 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap overflow-x-auto max-h-56">
              {onboardingPrompt}
            </pre>
          </div>
        )}
      </div>

      {/* Kanban View */}
      {viewMode === "kanban" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 items-start">
          {KANBAN_COLUMNS.map((col) => {
            const colItems = filteredTasks.filter(
              (t) => t.status === col.status
            );
            return (
              <section
                key={col.status}
                aria-label={col.title}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                  <h3 className="text-xs font-bold text-[var(--text-primary)]">
                    {col.title}
                  </h3>
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">
                    {colItems.length}
                  </span>
                </div>

                {colItems.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                    Kosong
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {colItems.map((task) => {
                      const isExpanded = expandedDetails[task.id] ?? false;
                      const complexityInfo = COMPLEXITY_META[task.complexity];
                      return (
                        <article
                          key={task.id}
                          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[var(--bg-surface-2)] text-[var(--text-primary)]">
                              {task.code}
                            </span>
                            <span
                              className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${complexityInfo.style}`}
                            >
                              {complexityInfo.label}
                            </span>
                          </div>

                          <h4 className="text-xs font-semibold text-[var(--text-primary)] leading-snug">
                            {task.title}
                          </h4>

                          <div className="text-[11px] text-[var(--accent-text)] font-medium">
                            {task.recommendation.antigravityLabel}
                          </div>

                          <div className="flex items-center gap-1.5 pt-1">
                            <label
                              htmlFor={`kanban-status-${task.id}`}
                              className="sr-only"
                            >
                              Ubah status {task.code}
                            </label>
                            <select
                              id={`kanban-status-${task.id}`}
                              disabled={savingTaskId === task.id}
                              value={task.status}
                              onChange={(e) =>
                                void handleStatusChange(
                                  task.id,
                                  e.target.value as TaskStatus
                                )
                              }
                              className="flex-1 py-2 px-2 rounded text-[11px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                            >
                              {STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedDetails((prev) => ({
                                  ...prev,
                                  [task.id]: !isExpanded,
                                }))
                              }
                              aria-expanded={isExpanded}
                              className="min-h-[34px] px-2 rounded text-[11px] font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                              Detail
                            </button>
                          </div>

                          <CopyButton
                            text={task.antigravityPrompt}
                            label="Salin Prompt"
                            variant="primary"
                            className="w-full min-h-[36px]"
                          />

                          {isExpanded && (
                            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2 text-[11px] text-[var(--text-secondary)]">
                              <p>{task.description}</p>
                              <p className="text-[var(--text-muted)]">
                                {task.recommendation.reason}
                              </p>
                              {task.acceptanceCriteria.length > 0 && (
                                <div className="space-y-1">
                                  <div className="font-semibold text-[var(--text-secondary)]">
                                    Acceptance Criteria
                                  </div>
                                  <ul className="space-y-0.5 list-disc pl-4">
                                    {task.acceptanceCriteria.map((ac, idx) => (
                                      <li key={idx}>{ac}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {onEnrichSingleTask && (
                                <button
                                  type="button"
                                  disabled={enrichingTaskId === task.id || isEnriching}
                                  onClick={() => void handleEnrichOne(task.id)}
                                  className="min-h-[30px] px-2.5 rounded text-[11px] font-semibold border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent-text)] hover:border-[var(--border-strong)] disabled:opacity-50"
                                >
                                  {enrichingTaskId === task.id
                                    ? "Mempertajam..."
                                    : "Pertajam Prompt"}
                                </button>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : groupedPhases.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-muted)]">
          Tidak ada task sesuai filter.{" "}
          <button
            type="button"
            onClick={() => {
              setStatusFilter("all");
              setComplexityFilter("all");
            }}
            className="text-[var(--accent-text)] font-semibold hover:underline ml-1"
          >
            Reset
          </button>
        </div>
      ) : (
        groupedPhases.map((phase) => (
          <section key={phase.phaseNumber} className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-1">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                <span className="font-mono text-[var(--accent-text)] mr-2">
                  FASE {phase.phaseNumber}
                </span>
                {phase.phaseTitle}
              </h3>
              <span className="text-xs text-[var(--text-muted)]">
                {phase.items.filter((i) => i.status === "done").length}/
                {phase.items.length}
              </span>
            </div>

            <div className="space-y-2">
              {phase.items.map((task) => {
                const isExpanded = expandedDetails[task.id] ?? false;
                const complexityInfo = COMPLEXITY_META[task.complexity];

                return (
                  <article
                    key={task.id}
                    className={`rounded-lg border transition-colors ${
                      task.status === "done"
                        ? "border-[var(--border-subtle)] bg-[var(--bg-surface)]/65"
                        : task.status === "failed"
                        ? "border-[var(--danger)]/40 bg-[var(--bg-surface)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                    }`}
                  >
                    {/* Compact Task Header Row */}
                    <div className="p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                            {task.code}
                          </span>
                          <h4
                            className={`text-sm font-semibold ${
                              task.status === "done"
                                ? "line-through text-[var(--text-muted)]"
                                : "text-[var(--text-primary)]"
                            }`}
                          >
                            {task.title}
                          </h4>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`text-[11px] font-medium px-1.5 py-0.5 rounded ${complexityInfo.style}`}
                          >
                            {complexityInfo.label}
                          </span>
                          <span className="text-[var(--accent-text)] font-medium">
                            {task.recommendation.antigravityLabel}
                          </span>
                          <span className="text-[var(--text-muted)] hidden sm:inline">
                            ({task.recommendation.recommendedModels[0]})
                          </span>
                        </div>
                      </div>

                      {/* Quick Actions */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="flex items-center gap-0.5 bg-[var(--bg-canvas)] p-0.5 rounded-md border border-[var(--border-subtle)]">
                          {STATUS_OPTIONS.map((opt) => {
                            const active = task.status === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                disabled={savingTaskId === task.id}
                                onClick={() =>
                                  void handleStatusChange(task.id, opt.value)
                                }
                                aria-pressed={active}
                                className={`min-h-[40px] sm:min-h-[34px] px-2.5 rounded text-xs font-medium transition-colors inline-flex items-center gap-1 ${
                                  active
                                    ? opt.value === "done"
                                      ? "bg-[var(--success-soft)] text-[var(--success)]"
                                      : opt.value === "failed"
                                      ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                                      : opt.value === "in_progress"
                                      ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                                      : "bg-[var(--bg-surface-2)] text-[var(--text-primary)]"
                                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                }`}
                              >
                                {active && opt.value === "done" && (
                                  <CheckIcon className="w-3 h-3" />
                                )}
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedDetails((prev) => ({
                              ...prev,
                              [task.id]: !isExpanded,
                            }))
                          }
                          aria-expanded={isExpanded}
                          className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-md text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <span>Detail</span>
                          <ChevronDownIcon
                            className={`w-3.5 h-3.5 transition-transform ${
                              isExpanded ? "rotate-180" : "rotate-0"
                            }`}
                          />
                        </button>

                        <CopyButton
                          text={task.antigravityPrompt}
                          label="Salin Prompt"
                          variant="primary"
                        />
                      </div>
                    </div>

                    {/* Expandable Task Detail */}
                    {isExpanded && (
                      <div className="px-4 pb-4 pt-3 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 space-y-3 rounded-b-lg">
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          {task.description}
                        </p>

                        <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-1 text-xs">
                          <div className="font-semibold text-[var(--text-primary)]">
                            Model {preferredAgent}:{" "}
                            {task.recommendation.recommendedModels.join(" / ")}
                          </div>
                          <div className="text-[var(--text-secondary)]">
                            {task.recommendation.reason}
                          </div>
                        </div>

                        {task.acceptanceCriteria.length > 0 && (
                          <div className="space-y-1">
                            <div className="text-xs font-semibold text-[var(--text-secondary)]">
                              Acceptance Criteria
                            </div>
                            <ul className="space-y-0.5 text-xs text-[var(--text-secondary)] list-disc pl-4">
                              {task.acceptanceCriteria.map((ac, idx) => (
                                <li key={idx}>{ac}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-[var(--text-muted)]">
                              {task.recommendation.promptEnriched === false
                                ? "Prompt Dasar (siap dipakai, sedang atau bisa dipertajam)"
                                : "Prompt Lengkap AI (mengacu PRD)"}
                            </span>
                            {onEnrichSingleTask && (
                              <button
                                type="button"
                                disabled={enrichingTaskId === task.id || isEnriching}
                                onClick={() => void handleEnrichOne(task.id)}
                                className="min-h-[40px] sm:min-h-[32px] px-2.5 rounded text-[11px] font-semibold border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--accent-text)] hover:border-[var(--border-strong)] disabled:opacity-50"
                              >
                                {enrichingTaskId === task.id
                                  ? "Mempertajam..."
                                  : "Pertajam Prompt"}
                              </button>
                            )}
                          </div>
                          <pre className="p-3 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap overflow-x-auto">
                            {task.antigravityPrompt}
                          </pre>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
