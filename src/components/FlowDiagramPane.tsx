"use client";

import React, { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CopyButton } from "@/components/CopyButton";
import { MermaidDiagram } from "@/components/MermaidDiagram";
import { ProgressBanner } from "@/components/ProgressBanner";
import type { ClientProgressState } from "@/lib/sse-client";
import type { ProjectFlowVersion } from "@/types/planner";

interface FlowDiagramPaneProps {
  projectId: string;
  flows: ProjectFlowVersion[];
  latestPrdVersion: number;
  hasPrd: boolean;
  isBusy: boolean;
  progress?: ClientProgressState | null;
  onGenerateFlow: (customInstruction?: string) => Promise<void>;
}

export function FlowDiagramPane({
  projectId,
  flows,
  latestPrdVersion,
  hasPrd,
  isBusy,
  progress = null,
  onGenerateFlow,
}: FlowDiagramPaneProps) {
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [subTab, setSubTab] = useState<"flow" | "erd" | "markdown">("flow");
  const [customInstruction, setCustomInstruction] = useState("");

  const activeFlow = useMemo(() => {
    if (flows.length === 0) return undefined;
    if (selectedVersion) {
      return flows.find((f) => f.versionNumber === selectedVersion) || flows[0];
    }
    return flows[0];
  }, [flows, selectedVersion]);

  const isOutdated =
    Boolean(activeFlow) &&
    latestPrdVersion > 0 &&
    (activeFlow?.prdVersionNumber || 0) < latestPrdVersion;

  if (!activeFlow) {
    return (
      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 max-w-2xl mx-auto space-y-5">
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            App Flow, Peta Rute & Database ERD (FLOW.md)
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Generate diagram alur pengguna (Mermaid flowchart) dan relasi tabel/data (ERD) langsung dari PRD agar Antigravity / Claude Code memahami rute halaman, edge cases, dan struktur data secara presisi.
          </p>
        </div>

        {!hasPrd ? (
          <div className="rounded-md border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-xs text-[var(--text-muted)]">
            Susun PRD terlebih dahulu pada tab <strong>Perencanaan & PRD</strong> sebelum membuat App Flow & ERD.
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void onGenerateFlow(customInstruction).then(() => {
                setCustomInstruction("");
                setSelectedVersion(null);
              });
            }}
            className="space-y-3"
          >
            <div>
              <label
                htmlFor="flow-init-focus"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Fokus tambahan alur/diagram (opsional)
              </label>
              <input
                id="flow-init-focus"
                type="text"
                value={customInstruction}
                onChange={(e) => setCustomInstruction(e.target.value)}
                placeholder="Misal: tonjolkan alur login, checkout, dan error validasi..."
                className="w-full min-h-[40px] px-3 rounded-md text-sm bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
              />
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="min-h-[42px] px-5 rounded-md text-sm font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {isBusy ? "Menyusun Diagram..." : "Generate User Flow & ERD"}
            </button>

            {isBusy && (
              <ProgressBanner
                progress={progress}
                fallbackLabel="Memetakan User Flow & Database ERD (Mermaid)..."
                compact
              />
            )}
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {isOutdated && (
        <div
          role="status"
          className="rounded-lg border border-[var(--warning)]/40 bg-[var(--warning-soft)] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-xs text-[var(--text-primary)]">
            PRD sudah diperbarui ke <strong>Versi {latestPrdVersion}</strong>, sedangkan diagram ini dibuat dari{" "}
            <strong>PRD v{activeFlow.prdVersionNumber}</strong>.
          </p>
          <button
            type="button"
            disabled={isBusy}
            onClick={() =>
              void onGenerateFlow(
                `Sinkronkan App Flow & ERD dengan perubahan terbaru di PRD v${latestPrdVersion}`
              ).then(() => setSelectedVersion(null))
            }
            className="min-h-[34px] px-3 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {isBusy ? "Menyinkronkan..." : "Sinkronkan dengan PRD Terbaru"}
          </button>
        </div>
      )}

      {/* Top Controls */}
      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <label htmlFor="flow-version-select" className="sr-only">
            Pilih versi App Flow
          </label>
          <select
            id="flow-version-select"
            value={activeFlow.versionNumber}
            onChange={(e) => setSelectedVersion(Number(e.target.value))}
            className="py-2 px-3 rounded-md text-xs font-semibold bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
          >
            {flows.map((f) => (
              <option key={f.id} value={f.versionNumber}>
                Flow v{f.versionNumber} (PRD v{f.prdVersionNumber})
              </option>
            ))}
          </select>

          <p className="text-xs text-[var(--text-secondary)] truncate max-w-xl">
            {activeFlow.summary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/projects/${projectId}/export?format=flow`}
            className="inline-flex items-center min-h-[38px] px-3 rounded-md text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
          >
            Unduh FLOW.md
          </a>
          <CopyButton
            text={activeFlow.markdown}
            label="Salin FLOW.md"
            variant="primary"
          />
        </div>
      </div>

      {/* Sub-tabs & Regenerate form */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Tampilan App Flow"
          className="inline-flex max-w-full overflow-x-auto p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] self-start"
        >
          {[
            { id: "flow" as const, label: "User Flow & Route Map" },
            { id: "erd" as const, label: "Database ERD" },
            { id: "markdown" as const, label: "FLOW.md" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={subTab === tab.id}
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[36px] px-3 rounded-md text-xs font-semibold transition-colors ${
                subTab === tab.id
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onGenerateFlow(customInstruction).then(() => {
              setCustomInstruction("");
              setSelectedVersion(null);
            });
          }}
          className="flex flex-1 max-w-xl gap-2"
        >
          <label htmlFor="flow-regen-input" className="sr-only">
            Instruksi pembaruan diagram
          </label>
          <input
            id="flow-regen-input"
            type="text"
            value={customInstruction}
            onChange={(e) => setCustomInstruction(e.target.value)}
            placeholder="Minta penyesuaian alur / tambah tabel ERD..."
            className="flex-1 min-h-[38px] px-3 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
          />
          <button
            type="submit"
            disabled={isBusy}
            className="min-h-[38px] px-3.5 rounded-md text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] disabled:opacity-60"
          >
            {isBusy ? "Memperbarui..." : "Generate Ulang"}
          </button>
        </form>
      </div>

      {isBusy && (
        <ProgressBanner
          progress={progress}
          fallbackLabel="Memperbarui User Flow & ERD..."
          compact
        />
      )}

      {/* Sub-tab Body */}
      {subTab === "flow" && (
        <div className="space-y-4">
          <MermaidDiagram
            key={`flow-${activeFlow.id}`}
            title="User Flow & Navigasi Layar (flowchart TD)"
            code={activeFlow.userFlowMermaid}
          />
          {activeFlow.routeMapMarkdown && (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Peta Rute & Halaman
              </h3>
              <div className="prd-prose min-w-0 overflow-x-auto">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {activeFlow.routeMapMarkdown}
                </ReactMarkdown>
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === "erd" && (
        <MermaidDiagram
          key={`erd-${activeFlow.id}`}
          title="Database / Data Store Entity Relationship Diagram (erDiagram)"
          code={activeFlow.erdMermaid}
        />
      )}

      {subTab === "markdown" && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="prd-prose min-w-0">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {activeFlow.markdown}
            </ReactMarkdown>
          </div>
        </div>
      )}
    </div>
  );
}
