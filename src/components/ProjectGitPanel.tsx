"use client";

import React, { useState } from "react";
import { AppLink } from "@/components/AppLink";
import { CopyButton } from "@/components/CopyButton";
import type { GitWorkflowMode, PlannerProject } from "@/types/planner";

interface ProjectGitPanelProps {
  project: PlannerProject;
  hasGithubToken: boolean;
  kickoffPrompt: string;
  onProjectUpdated: (nextProject: PlannerProject) => void;
  onClose: () => void;
}

function defaultRepoSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "ai-planner-app"
  );
}

export function ProjectGitPanel({
  project,
  hasGithubToken,
  kickoffPrompt,
  onProjectUpdated,
  onClose,
}: ProjectGitPanelProps) {
  const [gitWorkflowMode, setGitWorkflowMode] = useState<GitWorkflowMode>(
    project.gitWorkflowMode || "solo_dev"
  );
  const [repoName, setRepoName] = useState(defaultRepoSlug(project.title));
  const [repoPrivate, setRepoPrivate] = useState(true);
  const [workspacePath, setWorkspacePath] = useState(
    project.workspacePath || ""
  );

  const [submitting, setSubmitting] = useState(false);
  const [savingMode, setSavingMode] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modeSavedMsg, setModeSavedMsg] = useState<string | null>(null);
  const [bootstrapSummary, setBootstrapSummary] = useState<string | null>(null);

  const handleSaveModeOnly = async () => {
    setSavingMode(true);
    setErrorMsg(null);
    setModeSavedMsg(null);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gitWorkflowMode,
          workspacePath: workspacePath.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        project?: PlannerProject;
        error?: string;
      };
      if (!res.ok || !data.project) {
        setErrorMsg(data.error || "Gagal menyimpan pola branching.");
        return;
      }
      onProjectUpdated(data.project);
      setModeSavedMsg("Pola branching berhasil disimpan.");
    } catch {
      setErrorMsg("Koneksi gagal saat menyimpan pola branching.");
    } finally {
      setSavingMode(false);
    }
  };

  const handleBootstrap = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setModeSavedMsg(null);
    setBootstrapSummary(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/github/bootstrap`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: repoName.trim() || undefined,
          isPrivate: repoPrivate,
          workspacePath: workspacePath.trim() || undefined,
          gitWorkflowMode,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        repo?: { fullName: string; htmlUrl: string };
        targetDir?: string;
        fileCount?: number;
        branchesPushed?: string[];
        project?: PlannerProject;
        error?: string;
      };
      if (!res.ok || !data.repo || !data.project) {
        setErrorMsg(
          data.error || "Gagal membuat repo GitHub & menyiapkan folder lokal."
        );
        return;
      }
      setWorkspacePath(data.targetDir || "");
      onProjectUpdated(data.project);
      const branches = data.branchesPushed?.join(" & ") || "main";
      setBootstrapSummary(
        `Selesai! ${data.fileCount} file konteks ditulis dan branch ${branches} sudah di-push ke GitHub.`
      );
    } catch {
      setErrorMsg("Koneksi gagal saat menyiapkan repo GitHub & folder lokal.");
    } finally {
      setSubmitting(false);
    }
  };

  const repoUrl = project.githubRepo
    ? `https://github.com/${project.githubRepo}`
    : "";

  return (
    <section
      aria-label="Panel GitHub Kickoff Proyek"
      className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              GitHub Kickoff (1 Klik)
            </h2>
            {project.githubRepo && (
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[var(--success-soft)] text-[var(--success)] border border-[var(--success)]/30">
                Repo & Folder Siap Ngoding
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {project.githubRepo
              ? "Proyek sudah siap dijalankan di Antigravity. Selanjutnya kelola commit, branch, dan PR langsung dari Antigravity atau GitHub Desktop."
              : "Buat repo GitHub, folder proyek lokal, dokumen konteks, dan branch awal otomatis. Setelah itu lanjut ngoding di Antigravity."}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[34px] px-3 rounded-md text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] shrink-0 whitespace-nowrap"
        >
          Tutup
        </button>
      </div>

      {!project.githubRepo ? (
        <form onSubmit={(e) => void handleBootstrap(e)} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="kickoff-workflow-mode"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Pola Branching Agent
              </label>
              <select
                id="kickoff-workflow-mode"
                value={gitWorkflowMode}
                onChange={(e) =>
                  setGitWorkflowMode(e.target.value as GitWorkflowMode)
                }
                className="w-full py-2.5 px-3 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
              >
                <option value="solo_dev">Solo (main + dev)</option>
                <option value="feature_branch">
                  Eksperimen Aman (main + dev + feat/*)
                </option>
                <option value="none">Bebas / Nonaktifkan aturan</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="kickoff-repo-name"
                  className="block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Nama Repo GitHub
                </label>
                <label className="inline-flex items-center gap-2 min-h-[40px] sm:min-h-0 py-1 cursor-pointer text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={repoPrivate}
                    onChange={(e) => setRepoPrivate(e.target.checked)}
                    className="w-4 h-4 accent-[var(--accent)]"
                  />
                  <span>Private</span>
                </label>
              </div>
              <input
                id="kickoff-repo-name"
                type="text"
                value={repoName}
                onChange={(e) => setRepoName(e.target.value)}
                placeholder="nama-repo"
                required={hasGithubToken}
                className="w-full min-h-[38px] px-3 rounded-md text-xs font-mono bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>

            <div>
              <label
                htmlFor="kickoff-workspace-path"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Folder Lokal (opsional)
              </label>
              <input
                id="kickoff-workspace-path"
                type="text"
                value={workspacePath}
                onChange={(e) => setWorkspacePath(e.target.value)}
                placeholder={`Otomatis di ../${repoName || "nama-repo"}`}
                className="w-full min-h-[38px] px-3 rounded-md text-xs font-mono bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>
          </div>

          {!hasGithubToken ? (
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[var(--text-secondary)]">
                Hubungkan GitHub Personal Access Token di Settings untuk membuat repo & setup Git otomatis dalam 1 klik. Pola branching tetap bisa disimpan untuk export ZIP.
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={savingMode}
                  onClick={() => void handleSaveModeOnly()}
                  className="min-h-[36px] px-3.5 rounded-md text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] disabled:opacity-60 whitespace-nowrap"
                >
                  {savingMode ? "Menyimpan..." : "Simpan Pola Branching"}
                </button>
                <AppLink
                  href="/settings"
                  className="inline-flex items-center min-h-[36px] px-3.5 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] whitespace-nowrap"
                >
                  Buka Settings GitHub
                </AppLink>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
              >
                {submitting
                  ? "Menyiapkan Repo & Folder..."
                  : "Buat Repo & Siapkan Folder (1 Klik)"}
              </button>
              <span className="text-[11px] text-[var(--text-muted)]">
                Menulis PRD, FLOW, DESIGN, TASKS, AGENTS, & .gitignore lalu push branch awal.
              </span>
            </div>
          )}

          {modeSavedMsg && (
            <p role="status" className="text-xs font-medium text-[var(--success)]">
              {modeSavedMsg}
            </p>
          )}
          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-[var(--danger)]">
              {errorMsg}
            </p>
          )}
        </form>
      ) : (
        <div className="space-y-3">
          {bootstrapSummary && (
            <div
              role="status"
              className="rounded-md border border-[var(--success)]/30 bg-[var(--success-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--success)]"
            >
              {bootstrapSummary}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Repo GitHub
              </div>
              <a
                href={repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-xs font-mono font-semibold text-[var(--accent-text)] hover:underline break-all"
              >
                {project.githubRepo}
              </a>
            </div>

            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Folder Proyek Lokal
              </div>
              {project.workspacePath ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <code className="text-[11px] font-mono text-[var(--text-primary)] break-all min-w-0">
                    {project.workspacePath}
                  </code>
                  <CopyButton
                    text={project.workspacePath}
                    label="Salin Path"
                    className="shrink-0 whitespace-nowrap"
                  />
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[var(--text-muted)]">
                    Belum disiapkan
                  </span>
                  {hasGithubToken && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleBootstrap()}
                      className="min-h-[32px] px-3 rounded-md text-[11px] font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
                    >
                      {submitting ? "Menyiapkan..." : "Siapkan Folder Lokal"}
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Prompt Mulai Ngoding
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Buka folder proyek di Antigravity lalu tempel Prompt Onboarding untuk mulai.
              </p>
              <CopyButton
                text={kickoffPrompt}
                label="Salin Prompt Onboarding"
                className="whitespace-nowrap"
              />
            </div>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-[var(--danger)]">
              {errorMsg}
            </p>
          )}

          <p className="text-[11px] text-[var(--text-muted)]">
            Selanjutnya kelola commit, branch, dan PR langsung dari Antigravity atau GitHub Desktop.
          </p>
        </div>
      )}
    </section>
  );
}
