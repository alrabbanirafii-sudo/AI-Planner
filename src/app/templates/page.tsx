"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppLink } from "@/components/AppLink";
import { useAppShell } from "@/components/AppShell";
import { TrashIcon } from "@/components/Icons";
import type { StarterTemplate, TemplateCategory } from "@/types/planner";

const CATEGORY_TABS: Array<{ id: "all" | TemplateCategory; label: string }> = [
  { id: "all", label: "Semua" },
  { id: "starter_stack", label: "Stack Blueprint" },
  { id: "app", label: "Aplikasi" },
  { id: "custom", label: "Template Saya" },
];

const CATEGORY_LABELS: Record<TemplateCategory, string> = {
  starter_stack: "Stack Blueprint",
  app: "Aplikasi",
  custom: "Template Saya",
};

export default function TemplatesHubPage() {
  const router = useRouter();
  const { refreshProjects } = useAppShell();

  const [templates, setTemplates] = useState<StarterTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [category, setCategory] = useState<"all" | TemplateCategory>("all");
  const [search, setSearch] = useState("");
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);

  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importedTemplate, setImportedTemplate] =
    useState<StarterTemplate | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/templates", { cache: "no-store" });
        if (!res.ok) throw new Error("Gagal memuat daftar template.");
        const data = (await res.json()) as { templates: StarterTemplate[] };
        if (!cancelled) {
          setTemplates(data.templates || []);
          setLoadError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Gagal memuat template."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const retryLoad = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/templates", { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal memuat daftar template.");
      const data = (await res.json()) as { templates: StarterTemplate[] };
      setTemplates(data.templates || []);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Gagal memuat template."
      );
    } finally {
      setLoading(false);
    }
  };

  const filtered = useMemo(() => {
    return templates.filter((tpl) => {
      if (category !== "all" && tpl.category !== category) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchText =
          tpl.title.toLowerCase().includes(q) ||
          tpl.summary.toLowerCase().includes(q) ||
          tpl.stack.some((s) => s.toLowerCase().includes(q));
        if (!matchText) return false;
      }
      return true;
    });
  }, [templates, category, search]);

  const handleUseTemplate = async (slug: string) => {
    setBusySlug(slug);
    setActionError(null);
    try {
      const res = await fetch(`/api/templates/${slug}/use`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        project?: { id: string };
        error?: string;
      };
      if (!res.ok || !data.project?.id) {
        setActionError(data.error || "Gagal menggunakan template.");
        return;
      }
      await refreshProjects();
      router.push(`/projects/${data.project.id}`);
    } catch {
      setActionError("Koneksi gagal saat menyalin template.");
    } finally {
      setBusySlug(null);
    }
  };

  const handleDeleteCustom = async (slug: string) => {
    if (confirmDeleteSlug !== slug) {
      setConfirmDeleteSlug(slug);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => {
        setConfirmDeleteSlug((cur) => (cur === slug ? null : cur));
      }, 4000);
      return;
    }
    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    setConfirmDeleteSlug(null);
    setBusySlug(slug);
    setActionError(null);
    try {
      const res = await fetch(`/api/templates/${slug}`, { method: "DELETE" });
      if (res.ok) {
        setTemplates((prev) => prev.filter((t) => t.slug !== slug));
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(data.error || "Gagal menghapus template.");
      }
    } finally {
      setBusySlug(null);
    }
  };

  const handleFileImportChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setImportError(null);
    if (file.size > 512_000) {
      setImportError("Ukuran file melebihi batas 500 KB.");
      input.value = "";
      return;
    }
    try {
      const text = await file.text();
      setImportJson(text);
    } catch {
      setImportError("Gagal membaca file JSON.");
    } finally {
      input.value = "";
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importJson.trim()) {
      setImportError("Tempel JSON blueprint atau pilih file .json terlebih dahulu.");
      return;
    }
    setImporting(true);
    setImportError(null);
    setImportedTemplate(null);
    try {
      const res = await fetch("/api/templates/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: importJson,
      });
      const data = (await res.json().catch(() => ({}))) as {
        template?: StarterTemplate;
        error?: string;
      };
      if (!res.ok || !data.template) {
        setImportError(data.error || "Gagal mengimpor blueprint.");
        return;
      }
      setTemplates((prev) => [data.template!, ...prev]);
      setImportedTemplate(data.template);
      setImportJson("");
      setImportOpen(false);
      setCategory("custom");
    } catch {
      setImportError("Koneksi gagal saat mengimpor blueprint.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            Blueprints & Template Saya
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Blueprint stack, prompt install Antigravity, PRD, App Flow, Design Spec, dan ekspor/impor JSON siap pakai.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setImportOpen((prev) => !prev);
            setImportError(null);
          }}
          className="shrink-0 whitespace-nowrap min-h-[38px] px-3.5 rounded-md text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] self-start sm:self-auto"
        >
          {importOpen ? "Tutup Impor" : "Impor Blueprint (.json)"}
        </button>
      </div>

      {importedTemplate && (
        <div
          role="status"
          className="rounded-md border border-[var(--success)]/40 bg-[var(--success)]/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <span className="text-[var(--text-primary)] font-medium">
            Blueprint &ldquo;{importedTemplate.title}&rdquo; berhasil diimpor ke Template Saya.
          </span>
          <AppLink
            href={`/templates/${importedTemplate.slug}`}
            className="font-semibold text-[var(--accent-text)] hover:underline whitespace-nowrap"
          >
            Buka Detail Blueprint
          </AppLink>
        </div>
      )}

      {importOpen && (
        <form
          onSubmit={(e) => void handleImportSubmit(e)}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Impor Blueprint JSON
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Pilih file <code>.blueprint.json</code> hasil ekspor atau tempel isi JSON-nya langsung di bawah.
              </p>
            </div>
            <label className="inline-flex items-center justify-center min-h-[36px] px-3 rounded-md text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] cursor-pointer shrink-0 whitespace-nowrap">
              <span>Pilih File .json</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleFileImportChange(e)}
                className="sr-only"
              />
            </label>
          </div>

          <textarea
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
            rows={6}
            placeholder='{"schemaVersion": 1, "blueprint": { "title": "...", ... }}'
            aria-label="Isi JSON blueprint"
            className="w-full p-3 rounded-md text-xs font-mono bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />

          {importError && (
            <p role="alert" className="text-xs font-medium text-[var(--danger)]">
              {importError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setImportOpen(false);
                setImportError(null);
              }}
              className="min-h-[36px] px-3.5 rounded-md text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={importing}
              className="min-h-[36px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {importing ? "Mengimpor..." : "Simpan ke Template Saya"}
            </button>
          </div>
        </form>
      )}

      {/* Category & Search Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="radiogroup"
          aria-label="Filter kategori template"
          className="flex flex-wrap gap-1.5"
        >
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setCategory(tab.id)}
                className={`min-h-[38px] px-3 rounded-md text-xs font-semibold border transition-colors ${
                  active
                    ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="w-full sm:w-64">
          <label htmlFor="template-search" className="sr-only">
            Cari template atau stack
          </label>
          <input
            id="template-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari template atau stack..."
            className="w-full min-h-[38px] px-3 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger)] font-medium"
        >
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="h-48 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
          <div className="h-48 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
          <div className="h-48 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
        </div>
      ) : loadError ? (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] p-5 text-sm space-y-3">
          <p className="text-[var(--danger)] font-medium">{loadError}</p>
          <button
            type="button"
            onClick={() => void retryLoad()}
            className="min-h-[40px] px-4 rounded-md text-xs font-semibold bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]"
          >
            Muat Ulang
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)]/50 p-8 text-center space-y-2">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {category === "custom"
              ? "Belum ada template pribadi tersimpan."
              : "Tidak ada template yang cocok."}
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            {category === "custom"
              ? 'Buka proyek mana saja yang sudah punya PRD lalu klik "Simpan Template" di header proyek.'
              : "Coba ubah kata kunci pencarian atau filter kategori."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((tpl) => (
            <article
              key={tpl.id}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex flex-col justify-between gap-4 hover:border-[var(--border-strong)] transition-colors"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--accent-text)]">
                    {CATEGORY_LABELS[tpl.category]}
                  </span>
                  {tpl.isCustom && (
                    <button
                      type="button"
                      disabled={busySlug === tpl.slug}
                      onClick={() => void handleDeleteCustom(tpl.slug)}
                      aria-label={
                        confirmDeleteSlug === tpl.slug
                          ? `Konfirmasi hapus template ${tpl.title}`
                          : `Hapus template ${tpl.title}`
                      }
                      className={
                        confirmDeleteSlug === tpl.slug
                          ? "min-h-[34px] px-2.5 flex items-center justify-center rounded text-[11px] font-semibold bg-[var(--danger)] text-white"
                          : "min-w-[34px] min-h-[34px] flex items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                      }
                    >
                      {confirmDeleteSlug === tpl.slug ? (
                        "Yakin Hapus?"
                      ) : (
                        <TrashIcon className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                <div>
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    {tpl.title}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-1 line-clamp-2">
                    {tpl.summary}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1">
                  {tpl.stack.slice(0, 4).map((tech) => (
                    <span
                      key={tech}
                      className="text-[11px] px-2 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                    >
                      {tech}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                  <span>
                    {tpl.prdSections.length} PRD · {tpl.tasks.length} task
                  </span>
                  {tpl.flow && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      App Flow
                    </span>
                  )}
                  {tpl.designSpec && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      Design Spec
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <AppLink
                  href={`/templates/${tpl.slug}`}
                  className="flex-1 min-h-[40px] px-3 rounded-md text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] flex items-center justify-center"
                >
                  Lihat Detail
                </AppLink>
                <button
                  type="button"
                  disabled={busySlug === tpl.slug}
                  onClick={() => void handleUseTemplate(tpl.slug)}
                  className="flex-1 min-h-[40px] px-3 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
                >
                  {busySlug === tpl.slug ? "Menyiapkan..." : "Pakai Template"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
