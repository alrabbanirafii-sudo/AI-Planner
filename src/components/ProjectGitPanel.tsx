"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { GitWorkflowMode, PlannerProject } from "@/types/planner";

interface LocalGitStatusData {
  configured: boolean;
  exists: boolean;
  isGitRepo: boolean;
  branch: string;
  dirtyCount: number;
  lastCommit: string;
  remoteUrl: string;
  error?: string;
}

interface ProjectGitPanelProps {
  project: PlannerProject;
  hasGithubToken: boolean;
  onProjectUpdated: (nextProject: PlannerProject) => void;
  onTasksSynced?: () => void;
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
  onProjectUpdated,
  onTasksSynced,
  onClose,
}: ProjectGitPanelProps) {
  const [gitWorkflowMode, setGitWorkflowMode] = useState<GitWorkflowMode>(
    project.gitWorkflowMode || "solo_dev"
  );
  const [workspacePath, setWorkspacePath] = useState(
    project.workspacePath || ""
  );
  const [githubRepo, setGithubRepo] = useState(project.githubRepo || "");

  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [gitStatus, setGitStatus] = useState<LocalGitStatusData | null>(null);
  const [remoteBranches, setRemoteBranches] = useState<string[]>([]);
  const [loadingStatus, setLoadingStatus] = useState(false);

  const [syncingDocs, setSyncingDocs] = useState(false);
  const [pullingTasks, setPullingTasks] = useState(false);
  const [syncMsg, setSyncMsg] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  // Create GitHub Repo state
  const [repoName, setRepoName] = useState(defaultRepoSlug(project.title));
  const [repoPrivate, setRepoPrivate] = useState(true);
  const [creatingRepo, setCreatingRepo] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [repoResult, setRepoResult] = useState<{
    ok: boolean;
    text: string;
    url?: string;
  } | null>(null);

  // Create PR state
  const [prHead, setPrHead] = useState("dev");
  const [prBase, setPrBase] = useState("main");
  const [prTitle, setPrTitle] = useState("");
  const [creatingPr, setCreatingPr] = useState(false);
  const [prResult, setPrResult] = useState<{
    ok: boolean;
    text: string;
    url?: string;
    linkLabel?: string;
  } | null>(null);

  const fetchGitStatus = useCallback(
    async (includeBranches = true) => {
      if (!project.workspacePath && !project.githubRepo) return;
      setLoadingStatus(true);
      try {
        const res = await fetch(
          `/api/projects/${project.id}/git/status${
            includeBranches ? "?includeBranches=1" : ""
          }`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          local: LocalGitStatusData;
          remoteBranches: string[];
        };
        setGitStatus(data.local);
        setRemoteBranches(data.remoteBranches || []);
        if (data.local?.branch && data.local.branch !== "(belum ada commit)") {
          setPrHead((prev) =>
            prev === "dev" && data.local.branch !== "main"
              ? data.local.branch
              : prev
          );
        }
      } catch {
        // Ignore transient status read errors
      } finally {
        setLoadingStatus(false);
      }
    },
    [project.id, project.workspacePath, project.githubRepo]
  );

  useEffect(() => {
    if (!project.workspacePath && !project.githubRepo) return;
    let cancelled = false;

    fetch(`/api/projects/${project.id}/git/status?includeBranches=1`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            local: LocalGitStatusData;
            remoteBranches: string[];
          } | null
        ) => {
          if (cancelled || !data) return;
          setGitStatus(data.local);
          setRemoteBranches(data.remoteBranches || []);
          if (
            data.local?.branch &&
            data.local.branch !== "(belum ada commit)"
          ) {
            setPrHead((prev) =>
              prev === "dev" && data.local.branch !== "main"
                ? data.local.branch
                : prev
            );
          }
        }
      )
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [project.id, project.workspacePath, project.githubRepo]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigMsg(null);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gitWorkflowMode,
          workspacePath: workspacePath.trim(),
          githubRepo: githubRepo.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        project?: PlannerProject;
        error?: string;
      };
      if (!res.ok || !data.project) {
        setConfigMsg({
          ok: false,
          text: data.error || "Gagal menyimpan pengaturan Git.",
        });
        return;
      }
      setWorkspacePath(data.project.workspacePath || "");
      setGithubRepo(data.project.githubRepo || "");
      setGitWorkflowMode(data.project.gitWorkflowMode || "solo_dev");
      onProjectUpdated(data.project);
      setConfigMsg({
        ok: true,
        text: "Pengaturan Git & repo berhasil disimpan.",
      });
    } catch {
      setConfigMsg({
        ok: false,
        text: "Koneksi gagal saat menyimpan pengaturan Git.",
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSyncDocs = async () => {
    setSyncingDocs(true);
    setSyncMsg(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/git/sync-docs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspacePath: workspacePath.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        fileCount?: number;
        targetDir?: string;
        pulledTaskUpdates?: number;
        error?: string;
      };
      if (!res.ok) {
        setSyncMsg({
          ok: false,
          text: data.error || "Gagal menyinkronkan file konteks ke folder.",
        });
        return;
      }
      const pulledNote =
        data.pulledTaskUpdates && data.pulledTaskUpdates > 0
          ? ` (${data.pulledTaskUpdates} status task dari TASKS.md ikut tersinkron)`
          : "";
      setSyncMsg({
        ok: true,
        text: `${data.fileCount} file konteks berhasil ditulis ke ${data.targetDir}${pulledNote}.`,
      });
      if (data.pulledTaskUpdates && data.pulledTaskUpdates > 0) {
        onTasksSynced?.();
      }
      void fetchGitStatus(false);
    } catch {
      setSyncMsg({
        ok: false,
        text: "Koneksi gagal saat menyinkronkan dokumen.",
      });
    } finally {
      setSyncingDocs(false);
    }
  };

  const handlePullTaskStatuses = async () => {
    setPullingTasks(true);
    setSyncMsg(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/git/sync-docs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "pull_tasks",
          workspacePath: workspacePath.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        taskFileFound?: boolean;
        syncedCount?: number;
        totalMatched?: number;
        error?: string;
      };
      if (!res.ok) {
        setSyncMsg({
          ok: false,
          text: data.error || "Gagal menarik status task dari TASKS.md.",
        });
        return;
      }
      if (!data.taskFileFound) {
        setSyncMsg({
          ok: false,
          text: "File TASKS.md tidak ditemukan di folder proyek tersebut.",
        });
        return;
      }
      if (data.syncedCount && data.syncedCount > 0) {
        setSyncMsg({
          ok: true,
          text: `${data.syncedCount} status task berhasil ditarik dari TASKS.md lokal.`,
        });
        onTasksSynced?.();
      } else {
        setSyncMsg({
          ok: true,
          text: "Status task sudah sinkron (tidak ada perubahan baru di TASKS.md).",
        });
      }
    } catch {
      setSyncMsg({
        ok: false,
        text: "Koneksi gagal saat menarik status task.",
      });
    } finally {
      setPullingTasks(false);
    }
  };

  const handleCreateRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingRepo(true);
    setRepoResult(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/github/repo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: repoName.trim(),
          isPrivate: repoPrivate,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        repo?: { fullName: string; htmlUrl: string };
        project?: PlannerProject;
        error?: string;
      };
      if (!res.ok || !data.repo || !data.project) {
        setRepoResult({
          ok: false,
          text: data.error || "Gagal membuat repository GitHub.",
        });
        return;
      }
      setGithubRepo(data.repo.fullName);
      onProjectUpdated(data.project);
      setRepoResult({
        ok: true,
        text: `Repo ${data.repo.fullName} berhasil dibuat dan ditautkan.`,
        url: data.repo.htmlUrl,
      });
    } catch {
      setRepoResult({
        ok: false,
        text: "Koneksi gagal saat membuat repo GitHub.",
      });
    } finally {
      setCreatingRepo(false);
    }
  };

  const handleBootstrap = async () => {
    setBootstrapping(true);
    setRepoResult(null);
    setPrResult(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/github/bootstrap`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: repoName.trim() || undefined,
          isPrivate: repoPrivate,
          workspacePath: workspacePath.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        repo?: { fullName: string; htmlUrl: string };
        targetDir?: string;
        fileCount?: number;
        branchesPushed?: string[];
        localStatus?: LocalGitStatusData;
        project?: PlannerProject;
        error?: string;
      };
      if (!res.ok || !data.repo || !data.project) {
        const msg = data.error || "Gagal menyiapkan repo & Git lokal.";
        setRepoResult({ ok: false, text: msg });
        setPrResult({ ok: false, text: msg });
        return;
      }
      setGithubRepo(data.repo.fullName);
      setWorkspacePath(data.targetDir || "");
      if (data.localStatus) {
        setGitStatus(data.localStatus);
      }
      onProjectUpdated(data.project);
      const branches = data.branchesPushed?.join(" & ") || "main";
      const okText = `Selesai! ${data.fileCount} file ditulis ke ${data.targetDir}, branch ${branches} sudah di-push ke GitHub.`;
      setRepoResult({ ok: true, text: okText, url: data.repo.htmlUrl });
      setPrResult({
        ok: true,
        text: okText,
        url: data.repo.htmlUrl,
        linkLabel: "Buka Repo di GitHub",
      });
    } catch {
      const msg = "Koneksi gagal saat menyiapkan repo & Git lokal.";
      setRepoResult({ ok: false, text: msg });
      setPrResult({ ok: false, text: msg });
    } finally {
      setBootstrapping(false);
    }
  };

  const handleCreatePr = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingPr(true);
    setPrResult(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/github/pr`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          head: prHead.trim(),
          base: prBase.trim(),
          title: prTitle.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        pr?: { number: number; htmlUrl: string; title: string };
        error?: string;
      };
      if (!res.ok || !data.pr) {
        setPrResult({
          ok: false,
          text: data.error || "Gagal membuat Pull Request.",
        });
        return;
      }
      setPrTitle("");
      setPrResult({
        ok: true,
        text: `PR #${data.pr.number} berhasil dibuat.`,
        url: data.pr.htmlUrl,
        linkLabel: "Lihat PR di GitHub",
      });
      onTasksSynced?.();
    } catch {
      setPrResult({
        ok: false,
        text: "Koneksi gagal saat membuat Pull Request.",
      });
    } finally {
      setCreatingPr(false);
    }
  };

  return (
    <section
      aria-label="Panel Git dan GitHub Proyek"
      className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-5"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Git & GitHub Workflow (Solo)
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Atur disiplin branching untuk coding agent, sync dokumen langsung ke folder repo, dan buat repo/PR GitHub.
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

      {/* Section A: Git Workflow & Paths */}
      <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="git-workflow-mode"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Pola Branching Agent
            </label>
            <select
              id="git-workflow-mode"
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
            <label
              htmlFor="git-workspace-path"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Folder Proyek Lokal (opsional)
            </label>
            <input
              id="git-workspace-path"
              type="text"
              value={workspacePath}
              onChange={(e) => setWorkspacePath(e.target.value)}
              placeholder="C:\CODING\kosku-app"
              className="w-full min-h-[38px] px-3 rounded-md text-xs font-mono bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <div>
            <label
              htmlFor="git-github-repo"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Repo GitHub (opsional)
            </label>
            <input
              id="git-github-repo"
              type="text"
              value={githubRepo}
              onChange={(e) => setGithubRepo(e.target.value)}
              placeholder="owner/nama-repo atau URL"
              className="w-full min-h-[38px] px-3 rounded-md text-xs font-mono bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="submit"
            disabled={savingConfig}
            className="min-h-[36px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
          >
            {savingConfig ? "Menyimpan..." : "Simpan Pengaturan Git"}
          </button>
          {configMsg && (
            <span
              role={configMsg.ok ? "status" : "alert"}
              className={`text-xs font-medium ${
                configMsg.ok ? "text-[var(--success)]" : "text-[var(--danger)]"
              }`}
            >
              {configMsg.text}
            </span>
          )}
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-[var(--border-subtle)]">
        {/* Section B: Local Git Status & Sync Docs */}
        <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-[var(--text-primary)]">
              Status Git Lokal & Sync Dokumen
            </h3>
            {project.workspacePath && (
              <button
                type="button"
                disabled={loadingStatus}
                onClick={() => void fetchGitStatus(false)}
                className="min-h-[30px] px-2.5 rounded text-[11px] font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {loadingStatus ? "Memuat..." : "Refresh"}
              </button>
            )}
          </div>

          {!project.workspacePath ? (
            <p className="text-xs text-[var(--text-muted)]">
              Isi path <strong>Folder Proyek Lokal</strong> di atas untuk memantau branch aktif dan menyinkronkan file <code>AGENTS.md</code>, <code>PRD.md</code>, <code>FLOW.md</code>, <code>DESIGN.md</code>, & <code>TASKS.md</code> dalam 1 klik.
            </p>
          ) : gitStatus?.error ? (
            <p className="text-xs text-[var(--danger)]">{gitStatus.error}</p>
          ) : !gitStatus?.exists ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Folder belum ada di disk. Klik <strong>Sync Docs ke Folder</strong> untuk membuat folder sekaligus mengisi file konteks.
            </p>
          ) : !gitStatus.isGitRepo ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Folder ditemukan, tetapi belum diinisialisasi Git (<code>git init</code>).
            </p>
          ) : (
            <div className="space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono font-semibold text-[var(--accent-text)]">
                  {gitStatus.branch}
                </span>
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-medium ${
                    gitStatus.dirtyCount === 0
                      ? "border-[var(--success)]/40 text-[var(--success)] bg-[var(--success-soft)]"
                      : "border-[var(--warning)]/40 text-[var(--warning)] bg-[var(--warning-soft)]"
                  }`}
                >
                  {gitStatus.dirtyCount === 0
                    ? "Bersih"
                    : `${gitStatus.dirtyCount} perubahan belum commit`}
                </span>
              </div>
              {gitStatus.lastCommit && (
                <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                  Commit terakhir: {gitStatus.lastCommit}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={syncingDocs || pullingTasks || !workspacePath.trim()}
              onClick={() => void handleSyncDocs()}
              className="min-h-[36px] px-3.5 rounded-md text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] disabled:opacity-50 whitespace-nowrap"
            >
              {syncingDocs ? "Menyinkronkan..." : "Sync Docs ke Folder"}
            </button>
            <button
              type="button"
              disabled={pullingTasks || syncingDocs || !workspacePath.trim()}
              onClick={() => void handlePullTaskStatuses()}
              className="min-h-[36px] px-3 rounded-md text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 whitespace-nowrap"
            >
              {pullingTasks ? "Menarik..." : "Tarik Status Task"}
            </button>
          </div>
          {syncMsg && (
            <p
              role={syncMsg.ok ? "status" : "alert"}
              className={`text-[11px] font-medium break-all ${
                syncMsg.ok ? "text-[var(--success)]" : "text-[var(--danger)]"
              }`}
            >
              {syncMsg.text}
            </p>
          )}
        </div>

        {/* Section C: GitHub Actions (Create Repo / Create PR) */}
        <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-[var(--text-primary)]">
              Aksi GitHub (Repo & Pull Request)
            </h3>
            {project.githubRepo && (
              <a
                href={`https://github.com/${project.githubRepo}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-mono font-semibold text-[var(--accent-text)] hover:underline break-all"
              >
                {project.githubRepo}
              </a>
            )}
          </div>

          {!hasGithubToken ? (
            <div className="space-y-2 text-xs text-[var(--text-muted)]">
              <p>
                Hubungkan GitHub Personal Access Token di Settings untuk membuat repository atau Pull Request langsung dari AI-Planner.
              </p>
              <Link
                href="/settings"
                className="inline-flex items-center min-h-[34px] px-3 rounded-md text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
              >
                Buka Settings GitHub
              </Link>
            </div>
          ) : !project.githubRepo ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleBootstrap();
              }}
              className="space-y-2.5"
            >
              <p className="text-xs text-[var(--text-secondary)]">
                1 klik otomatis: buat repo di GitHub, buat folder lokal (default <code>../{repoName || "nama-repo"}</code>), tulis dokumen konteks, <code>git init</code>, lalu push <code>main</code> & <code>dev</code>.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  placeholder="nama-repo"
                  aria-label="Nama repository GitHub baru"
                  required
                  className="flex-1 min-h-[36px] px-3 rounded-md text-xs font-mono bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                />
                <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] px-1 whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={repoPrivate}
                    onChange={(e) => setRepoPrivate(e.target.checked)}
                  />
                  <span>Private</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={bootstrapping || creatingRepo}
                  className="min-h-[36px] px-3.5 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
                >
                  {bootstrapping
                    ? "Menyiapkan Repo & Git..."
                    : "Buat Repo & Setup Git (1 Klik)"}
                </button>
                <button
                  type="button"
                  disabled={bootstrapping || creatingRepo}
                  onClick={(e) =>
                    void handleCreateRepo(e as unknown as React.FormEvent)
                  }
                  className="min-h-[36px] px-3 rounded-md text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-60 whitespace-nowrap"
                >
                  {creatingRepo ? "Membuat..." : "Buat Repo Saja"}
                </button>
              </div>
              {repoResult && (
                <p
                  role={repoResult.ok ? "status" : "alert"}
                  className={`text-[11px] font-medium break-words ${
                    repoResult.ok
                      ? "text-[var(--success)]"
                      : "text-[var(--danger)]"
                  }`}
                >
                  {repoResult.text}{" "}
                  {repoResult.url && (
                    <a
                      href={repoResult.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline text-[var(--accent-text)] whitespace-nowrap"
                    >
                      Buka Repo di GitHub
                    </a>
                  )}
                </p>
              )}
            </form>
          ) : (
            <div className="space-y-3">
              {(!gitStatus?.isGitRepo || !project.workspacePath) && (
                <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Folder lokal belum tersambung Git.
                  </span>
                  <button
                    type="button"
                    disabled={bootstrapping}
                    onClick={() => void handleBootstrap()}
                    className="min-h-[30px] px-2.5 rounded text-[11px] font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
                  >
                    {bootstrapping
                      ? "Menyiapkan..."
                      : "Setup Git Lokal & Push Awal"}
                  </button>
                </div>
              )}
              <form onSubmit={(e) => void handleCreatePr(e)} className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="pr-head-input"
                    className="block text-[11px] text-[var(--text-muted)] mb-0.5"
                  >
                    Branch asal (head)
                  </label>
                  <input
                    id="pr-head-input"
                    list="github-branches-list"
                    type="text"
                    value={prHead}
                    onChange={(e) => setPrHead(e.target.value)}
                    placeholder="dev atau feat/..."
                    required
                    className="w-full min-h-[34px] px-2.5 rounded-md text-xs font-mono bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="pr-base-input"
                    className="block text-[11px] text-[var(--text-muted)] mb-0.5"
                  >
                    Branch tujuan (base)
                  </label>
                  <input
                    id="pr-base-input"
                    list="github-branches-list"
                    type="text"
                    value={prBase}
                    onChange={(e) => setPrBase(e.target.value)}
                    placeholder="main atau dev"
                    required
                    className="w-full min-h-[34px] px-2.5 rounded-md text-xs font-mono bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  />
                </div>
              </div>
              {remoteBranches.length > 0 && (
                <datalist id="github-branches-list">
                  {remoteBranches.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              )}
              <input
                type="text"
                value={prTitle}
                onChange={(e) => setPrTitle(e.target.value)}
                placeholder="Judul PR (opsional, otomatis dari nama branch)"
                aria-label="Judul Pull Request"
                className="w-full min-h-[34px] px-2.5 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
              />
              <button
                type="submit"
                disabled={creatingPr}
                className="min-h-[36px] px-3.5 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
              >
                {creatingPr ? "Membuat PR..." : "Buat Pull Request"}
              </button>
              {prResult && (
                <p
                  role={prResult.ok ? "status" : "alert"}
                  className={`text-[11px] font-medium ${
                    prResult.ok
                      ? "text-[var(--success)]"
                      : "text-[var(--danger)]"
                  }`}
                >
                  {prResult.text}{" "}
                  {prResult.url && (
                    <a
                      href={prResult.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline text-[var(--accent-text)]"
                    >
                      {prResult.linkLabel || "Lihat PR di GitHub"}
                    </a>
                  )}
                </p>
              )}
            </form>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
