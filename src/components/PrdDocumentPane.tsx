"use client";

import React, { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CopyButton } from "@/components/CopyButton";
import { ChevronDownIcon, DownloadIcon } from "@/components/Icons";
import { ProgressBanner } from "@/components/ProgressBanner";
import type { ClientProgressState } from "@/lib/sse-client";
import type { PlannerPrdVersion, PrdSection } from "@/types/planner";

interface PrdDocumentPaneProps {
  projectId: string;
  projectTitle: string;
  prdVersions: PlannerPrdVersion[];
  designVersionsQuery?: string;
  hasTasks: boolean;
  isGeneratingTasks: boolean;
  onGenerateTasks: () => void;
  onSaveManualPrd: (params: {
    title: string;
    sections: PrdSection[];
    saveAsNewVersion: boolean;
  }) => Promise<void>;
  onSkipToGeneratePrd: () => void;
  isGeneratingPrd: boolean;
  progress?: ClientProgressState | null;
}

export function PrdDocumentPane({
  projectId,
  projectTitle,
  prdVersions,
  designVersionsQuery = "",
  hasTasks,
  isGeneratingTasks,
  onGenerateTasks,
  onSaveManualPrd,
  onSkipToGeneratePrd,
  isGeneratingPrd,
  progress = null,
}: PrdDocumentPaneProps) {
  const [selectedVersionNum, setSelectedVersionNum] = useState<number | null>(
    null
  );
  const [exportOpen, setExportOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(projectTitle);
  const [draftSections, setDraftSections] = useState<PrdSection[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  const activePrd =
    prdVersions.find((v) => v.versionNumber === selectedVersionNum) ||
    prdVersions[0];

  useEffect(() => {
    if (!exportOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setExportOpen(false);
    }
    function onClickOutside(e: MouseEvent) {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onClickOutside);
    };
  }, [exportOpen]);

  const startEditing = () => {
    if (!activePrd) return;
    setDraftTitle(activePrd.title);
    setDraftSections(activePrd.sections.map((s) => ({ ...s })));
    setIsEditing(true);
  };

  const handleSaveEdit = async (saveAsNewVersion: boolean) => {
    setSavingEdit(true);
    try {
      await onSaveManualPrd({
        title: draftTitle,
        sections: draftSections,
        saveAsNewVersion,
      });
      if (saveAsNewVersion) {
        setSelectedVersionNum(null);
      }
      setIsEditing(false);
    } finally {
      setSavingEdit(false);
    }
  };

  if (!activePrd) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 text-center bg-[var(--bg-surface)] rounded-lg border border-[var(--border-subtle)] min-h-[380px]">
        <div className="max-w-md space-y-3">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            Dokumen PRD belum dibuat
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Jawab pertanyaan klarifikasi di panel percakapan sebelah kiri untuk
            menghasilkan PRD 7 bagian yang tajam, atau langsung susun draft awal
            sekarang.
          </p>
          <div className="pt-2 space-y-3">
            <button
              type="button"
              disabled={isGeneratingPrd}
              onClick={onSkipToGeneratePrd}
              className="min-h-[44px] px-4 rounded-md text-sm font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {isGeneratingPrd
                ? "Menyusun PRD..."
                : "Langsung Susun PRD v1"}
            </button>
            {isGeneratingPrd && (
              <div className="text-left">
                <ProgressBanner
                  progress={progress}
                  fallbackLabel="Menyusun PRD 7 bagian secara paralel..."
                  compact
                />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col bg-[var(--bg-surface)] rounded-lg border border-[var(--border-subtle)] min-h-[480px]">
      {/* Document Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="prd-version-select" className="sr-only">
            Pilih versi dokumen PRD
          </label>
          <select
            id="prd-version-select"
            value={activePrd.versionNumber}
            onChange={(e) => setSelectedVersionNum(Number(e.target.value))}
            className="py-[11px] px-3 rounded-md text-xs font-semibold bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
          >
            {prdVersions.map((v) => (
              <option key={v.id} value={v.versionNumber}>
                Versi {v.versionNumber}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isEditing ? (
            <button
              type="button"
              onClick={startEditing}
              className="min-h-[40px] px-3 rounded-md text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
            >
              Edit Manual
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="min-h-[40px] px-3 rounded-md text-xs font-medium border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)]"
            >
              Batal Edit
            </button>
          )}

          <CopyButton text={activePrd.markdown} label="Salin PRD" />

          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              aria-expanded={exportOpen}
              aria-haspopup="menu"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-md text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)] hover:bg-[var(--border-subtle)]"
            >
              <DownloadIcon className="w-3.5 h-3.5" />
              <span>Unduh</span>
              <ChevronDownIcon className="w-3.5 h-3.5" />
            </button>

            {exportOpen && (
              <div
                role="menu"
                aria-label="Opsi unduh dan handoff"
                className="absolute right-0 mt-1.5 w-60 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl p-1.5 z-20"
              >
                <a
                  role="menuitem"
                  href={`/api/projects/${projectId}/export?format=prd&version=${activePrd.versionNumber}`}
                  onClick={() => setExportOpen(false)}
                  className="flex items-center justify-between px-3 min-h-[40px] rounded-md text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                >
                  <span>Unduh PRD v{activePrd.versionNumber} (.md)</span>
                  <span className="text-[var(--text-muted)]">Markdown</span>
                </a>
                <a
                  role="menuitem"
                  href={`/api/projects/${projectId}/export?format=tasks&version=${activePrd.versionNumber}`}
                  onClick={() => setExportOpen(false)}
                  className="flex items-center justify-between px-3 min-h-[40px] rounded-md text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                >
                  <span>Unduh Tasks (.md)</span>
                  <span className="text-[var(--text-muted)]">Checklist</span>
                </a>
                <a
                  role="menuitem"
                  href={`/api/projects/${projectId}/export?format=zip&version=${activePrd.versionNumber}${
                    designVersionsQuery
                      ? `&designVersions=${encodeURIComponent(designVersionsQuery)}`
                      : ""
                  }`}
                  onClick={() => setExportOpen(false)}
                  className="flex items-center justify-between px-3 min-h-[40px] rounded-md text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--bg-surface-2)]"
                >
                  <span>Unduh Bundle v{activePrd.versionNumber}</span>
                  <span className="text-[var(--text-muted)]">.ZIP</span>
                </a>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={isGeneratingTasks}
            onClick={onGenerateTasks}
            className="min-h-[40px] px-3.5 rounded-md text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] disabled:opacity-60"
          >
            {isGeneratingTasks
              ? "Memecah Task..."
              : hasTasks
              ? "Susun Ulang Task"
              : "Pecah Jadi Task"}
          </button>
        </div>
      </div>

      {isGeneratingTasks && (
        <div className="px-4 pt-3">
          <ProgressBanner
            progress={progress}
            fallbackLabel="Menyusun struktur Task Benchmark..."
            compact
          />
        </div>
      )}

      {/* Table of Contents */}
      {!isEditing && activePrd.sections.length > 0 && (
        <nav
          aria-label="Daftar isi PRD"
          className="px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 flex flex-wrap gap-x-3 gap-y-1"
        >
          {activePrd.sections.map((sec, idx) => (
            <button
              key={sec.id}
              type="button"
              onClick={() =>
                document
                  .getElementById(`prd-sec-${sec.slug}`)
                  ?.scrollIntoView({ behavior: "smooth" })
              }
              className="inline-flex items-center min-h-[40px] sm:min-h-0 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent-text)] transition-colors cursor-pointer"
            >
              {idx + 1}. {sec.title}
            </button>
          ))}
        </nav>
      )}

      {/* Main Document Content or Editor */}
      <div className="p-5 sm:p-6 space-y-6">
        {isEditing ? (
          <div className="space-y-5">
            <div>
              <label
                htmlFor="prd-edit-title"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Judul Proyek di PRD
              </label>
              <input
                id="prd-edit-title"
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-md text-sm font-semibold bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-[var(--text-primary)]"
              />
            </div>

            {draftSections.map((sec, idx) => (
              <div key={sec.id} className="space-y-1.5">
                <label
                  htmlFor={`edit-sec-${sec.slug}`}
                  className="block text-sm font-semibold text-[var(--text-primary)]"
                >
                  {idx + 1}. {sec.title}
                </label>
                <textarea
                  id={`edit-sec-${sec.slug}`}
                  rows={6}
                  value={sec.content}
                  onChange={(e) =>
                    setDraftSections((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, content: e.target.value } : item
                      )
                    )
                  }
                  className="w-full p-3 rounded-md font-mono text-xs leading-relaxed bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--border-strong)] text-[var(--text-primary)]"
                />
              </div>
            ))}

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void handleSaveEdit(false)}
                className="min-h-[44px] px-4 rounded-md text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] disabled:opacity-60"
              >
                {savingEdit ? "Menyimpan..." : "Simpan ke Versi Ini"}
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void handleSaveEdit(true)}
                className="min-h-[44px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                {savingEdit ? "Menyimpan..." : "Simpan sebagai Versi Baru"}
              </button>
            </div>
          </div>
        ) : (
          <article className="space-y-8">
            <div className="pb-4 border-b border-[var(--border-subtle)]">
              <h2 className="text-xl font-bold text-[var(--text-primary)]">
                PRD: {activePrd.title}
              </h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Versi {activePrd.versionNumber} | Diperbarui{" "}
                {new Date(activePrd.createdAt).toLocaleString("id-ID")}
              </p>
            </div>

            {activePrd.sections.map((sec, idx) => (
              <section
                key={sec.id}
                id={`prd-sec-${sec.slug}`}
                className="scroll-mt-20 space-y-3 pb-6 border-b border-[var(--border-subtle)] last:border-b-0 last:pb-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    <span className="text-[var(--accent-text)] font-mono mr-2">
                      0{idx + 1}
                    </span>
                    {sec.title}
                  </h3>
                </div>
                <div className="prd-prose min-w-0">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      table: ({ children, ...props }) => (
                        <div className="w-full overflow-x-auto my-3.5 rounded-md border border-[var(--border-subtle)]">
                          <table {...props} className="!my-0 !border-0">
                            {children}
                          </table>
                        </div>
                      ),
                    }}
                  >
                    {sec.content}
                  </ReactMarkdown>
                </div>
              </section>
            ))}
          </article>
        )}
      </div>
    </div>
  );
}
