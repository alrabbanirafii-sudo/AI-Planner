"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppLink } from "@/components/AppLink";
import { useAppShell } from "@/components/AppShell";
import { ProgressBanner } from "@/components/ProgressBanner";
import {
  ClientApiError,
  postWithProgress,
  type ClientProgressState,
} from "@/lib/sse-client";
import type { DesignDevice, DesignStylePreset } from "@/types/planner";

const EXAMPLE_IDEAS = [
  {
    label: "Kasir Warkop",
    prompt:
      "Kepikiran bikin aplikasi kasir untuk warkop dan kedai kopi kecil. Bisa catat menu, hitung total dan kembalian otomatis, potong stok bahan sederhana, dan lihat rekap omzet harian.",
  },
  {
    label: "Event Kampus Polban",
    prompt:
      "Aplikasi buat tracking event kampus khususnya di Polban, ada daftar event minggu ini, filter kategori & poin SKKM, bookmark, dan pengajuan event dari himpunan.",
  },
  {
    label: "Tracker Keuangan",
    prompt:
      "Bikin aplikasi pencatat pemasukan, pengeluaran harian, dan target tabungan pribadi yang ringkas dipakai di HP maupun laptop dengan laporan kategori bulanan.",
  },
];

export default function HomePage() {
  const router = useRouter();
  const { projects, projectsLoading, desktopCollapsed, refreshProjects } = useAppShell();

  const [homeTab, setHomeTab] = useState<"plan" | "design">("plan");
  const [idea, setIdea] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const maxHeight = Math.round(window.innerHeight * 0.52);
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
  }, [idea, homeTab]);
  const [planMode, setPlanMode] = useState<"clarify" | "direct">("clarify");
  const [device, setDevice] = useState<DesignDevice>("mobile");
  const [stylePreset, setStylePreset] = useState<DesignStylePreset>("auto");
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState<ClientProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsApiKeyPrompt, setNeedsApiKeyPrompt] = useState(false);

  const submitPrompt = async (useSimulation = false) => {
    const trimmed = idea.trim();
    if (trimmed.length < 4) {
      setError("Tuliskan ide aplikasimu minimal beberapa kata terlebih dahulu.");
      return;
    }

    setSubmitting(true);
    setProgress({
      step: 1,
      total: homeTab === "design" ? 2 : planMode === "direct" ? 4 : 2,
      label:
        homeTab === "design"
          ? "Mempersiapkan rancangan prototipe UI..."
          : planMode === "direct"
          ? "Menyusun PRD 7 bagian secara paralel..."
          : "Menyiapkan pertanyaan klarifikasi...",
    });
    setError(null);
    setNeedsApiKeyPrompt(false);

    try {
      const payload =
        homeTab === "design"
          ? {
              idea: trimmed,
              mode: "design" as const,
              device,
              stylePreset,
              useSimulation,
            }
          : {
              idea: trimmed,
              mode: planMode,
              useSimulation,
            };

      const data = await postWithProgress<{
        project?: { id: string };
        defaultTab?: string;
      }>("/api/projects", payload, (state) => setProgress(state));

      if (data.project?.id) {
        await refreshProjects();
        const suffix = data.defaultTab === "design" ? "?tab=design" : "";
        router.push(`/projects/${data.project.id}${suffix}`);
      }
    } catch (err) {
      if (err instanceof ClientApiError) {
        if (err.code === "API_KEY_REQUIRED") {
          setNeedsApiKeyPrompt(true);
          setError(
            err.userMessage || "Mode AI Live aktif tetapi API key belum diisi."
          );
          return;
        }
        setError(err.userMessage || err.code || "Gagal memproses permintaan.");
        return;
      }
      setError("Koneksi ke server lokal gagal.");
    } finally {
      setSubmitting(false);
      setProgress(null);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitPrompt(false);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-8 sm:py-12 space-y-10">
      {/* Main Idea Composer */}
      <section aria-labelledby="composer-heading" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <h1
              id="composer-heading"
              className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]"
            >
              {homeTab === "plan"
                ? "Mau bikin apa hari ini?"
                : "Mau desain tampilan apa?"}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              {homeTab === "plan"
                ? "Tulis ide aplikasimu, AI bantu susun spesifikasi (PRD), alur layar, dan daftar task siap ngoding."
                : "Deskripsikan tampilan yang kamu bayangkan untuk dibuat prototipe HTML interaktif secara cepat."}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Pilih mode workspace"
            className="inline-flex p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] self-start shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={homeTab === "plan"}
              onClick={() => {
                setHomeTab("plan");
                setError(null);
              }}
              className={`min-h-[36px] px-4 rounded-md text-xs font-semibold border transition-colors ${
                homeTab === "plan"
                  ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)] border-[var(--border-strong)]/60"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Plan
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={homeTab === "design"}
              onClick={() => {
                setHomeTab("design");
                setError(null);
              }}
              className={`min-h-[36px] px-4 rounded-md text-xs font-semibold border transition-colors ${
                homeTab === "design"
                  ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)] border-[var(--border-strong)]/60"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Desain
            </button>
          </div>
        </div>

        <form
          onSubmit={handleFormSubmit}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4 shadow-sm"
        >
          <div>
            <label
              htmlFor="idea-input"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
            >
              {homeTab === "plan" ? "Ide aplikasi" : "Deskripsi tampilan UI"}
            </label>
            <textarea
              ref={textareaRef}
              id="idea-input"
              rows={7}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !submitting) {
                  e.preventDefault();
                  void submitPrompt(false);
                }
              }}
              disabled={submitting}
              spellCheck={false}
              placeholder={
                homeTab === "plan"
                  ? "Ceritakan ide aplikasimu..."
                  : "Ceritakan aplikasi atau layar yang mau dibuat prototipe UI-nya..."
              }
              className="w-full p-3.5 sm:p-4 rounded-md text-sm sm:text-base leading-relaxed bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-y overflow-y-auto min-h-[168px] sm:min-h-[200px] max-h-[52vh]"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {homeTab === "plan" ? (
              <div
                role="radiogroup"
                aria-label="Alur pembuatan"
                className="flex items-center gap-1.5"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={planMode === "clarify"}
                  onClick={() => setPlanMode("clarify")}
                  className={`min-h-[38px] px-3 rounded-md text-xs font-semibold border transition-colors ${
                    planMode === "clarify"
                      ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                      : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)]"
                  }`}
                >
                  Q&A dulu
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={planMode === "direct"}
                  onClick={() => setPlanMode("direct")}
                  className={`min-h-[38px] px-3 rounded-md text-xs font-semibold border transition-colors ${
                    planMode === "direct"
                      ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                      : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)]"
                  }`}
                >
                  Langsung PRD
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="radiogroup"
                  aria-label="Target perangkat"
                  className="inline-flex p-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={device === "mobile"}
                    onClick={() => setDevice("mobile")}
                    className={`min-h-[34px] px-3 rounded text-xs font-semibold ${
                      device === "mobile"
                        ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    HP
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={device === "desktop"}
                    onClick={() => setDevice("desktop")}
                    className={`min-h-[34px] px-3 rounded text-xs font-semibold ${
                      device === "desktop"
                        ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    Desktop
                  </button>
                </div>

                <div>
                  <label htmlFor="home-style-preset" className="sr-only">
                    Gaya visual
                  </label>
                  <select
                    id="home-style-preset"
                    value={stylePreset}
                    onChange={(e) =>
                      setStylePreset(e.target.value as DesignStylePreset)
                    }
                    className="py-2.5 px-2.5 rounded-md text-xs font-medium bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  >
                    <option value="auto">Gaya: Otomatis</option>
                    <option value="clean">Gaya: Clean Minimal</option>
                    <option value="dark">Gaya: Dark Workbench</option>
                    <option value="editorial">Gaya: Warm Editorial</option>
                  </select>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] px-5 rounded-md text-sm font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
            >
              {submitting
                ? homeTab === "design"
                  ? "Merancang UI..."
                  : "Memproses..."
                : homeTab === "design"
                ? "Buat Desain"
                : planMode === "clarify"
                ? "Mulai"
                : "Susun PRD"}
            </button>
          </div>

          {submitting && (
            <ProgressBanner
              progress={progress}
              fallbackLabel={
                homeTab === "design"
                  ? "Merancang prototipe UI..."
                  : "Memproses ide aplikasi..."
              }
              compact
            />
          )}

          {error && (
            <div
              role="alert"
              className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-xs space-y-2"
            >
              <p className="text-[var(--danger)] font-medium">{error}</p>
              {needsApiKeyPrompt && (
                <div className="flex flex-wrap items-center gap-2">
                  <AppLink
                    href="/settings"
                    className="inline-flex items-center min-h-[36px] px-3 rounded-md font-semibold bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]"
                  >
                    Atur Settings
                  </AppLink>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void submitPrompt(true)}
                    className="inline-flex items-center min-h-[36px] px-3 rounded-md font-semibold bg-[var(--accent)] text-[var(--accent-fg)]"
                  >
                    Pakai Mode Template
                  </button>
                </div>
              )}
            </div>
          )}
        </form>

        {/* Compact Quick Examples */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[var(--text-muted)] mr-0.5">
            Contoh ide:
          </span>
          {EXAMPLE_IDEAS.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => setIdea(item.prompt)}
              className="min-h-[36px] px-3 rounded-md text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors"
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {/* Saved Projects */}
      {(projectsLoading || projects.length > 0) && (
        <section
          aria-labelledby="recent-projects-heading"
          className={desktopCollapsed ? "space-y-3" : "space-y-3 lg:hidden"}
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <h2
              id="recent-projects-heading"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Rencana Tersimpan
            </h2>
            <span className="text-xs text-[var(--text-muted)]">
              {projectsLoading ? "Memuat..." : `${projects.length} proyek`}
            </span>
          </div>

          {projectsLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="h-20 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
              <div className="h-20 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {projects.map((proj) => {
                const pct =
                  proj.totalTasks > 0
                    ? Math.round((proj.doneTasks / proj.totalTasks) * 100)
                    : 0;
                const badgeText =
                  proj.prdVersionCount > 0
                    ? `PRD v${proj.prdVersionCount}`
                    : (proj.designCount || 0) > 0
                    ? `${proj.designCount} layar`
                    : "Q&A";
                const href =
                  proj.prdVersionCount === 0 && (proj.designCount || 0) > 0
                    ? `/projects/${proj.id}?tab=design`
                    : `/projects/${proj.id}`;
                return (
                  <AppLink
                    key={proj.id}
                    href={href}
                    className="block w-full text-left rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 hover:border-[var(--border-strong)] transition-colors space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {proj.title}
                      </h3>
                      <span className="shrink-0 text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--bg-surface-2)] text-[var(--text-secondary)]">
                        {badgeText}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
                      <span>
                        {proj.totalTasks > 0
                          ? `${proj.doneTasks}/${proj.totalTasks} task (${pct}%)`
                          : (proj.designCount || 0) > 0
                          ? `${proj.designCount} prototipe layar`
                          : "Belum ada task"}
                      </span>
                      <span>
                        {new Date(proj.updatedAt).toLocaleDateString("id-ID")}
                      </span>
                    </div>
                  </AppLink>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
