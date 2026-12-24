"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppLink } from "@/components/AppLink";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useAppShell } from "@/components/AppShell";
import { CopyButton } from "@/components/CopyButton";
import { MermaidDiagram } from "@/components/MermaidDiagram";
import type { StarterTemplate } from "@/types/planner";

function TemplateDetailContent({ slug }: { slug: string }) {
  const router = useRouter();
  const { refreshProjects, settings } = useAppShell();

  const [template, setTemplate] = useState<StarterTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    "overview" | "install" | "prd" | "context"
  >("overview");
  const [usingTemplate, setUsingTemplate] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/templates/${slug}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(data.error || "Template tidak ditemukan.");
        }
        const data = (await res.json()) as { template: StarterTemplate };
        if (!cancelled) {
          setTemplate(data.template);
          setLoadError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Gagal memuat detail template."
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
  }, [slug]);

  const handleUseTemplate = async () => {
    if (!template) return;
    setUsingTemplate(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/templates/${template.slug}/use`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        project?: { id: string };
        error?: string;
      };
      if (!res.ok || !data.project?.id) {
        setActionError(data.error || "Gagal membuat proyek dari template.");
        return;
      }
      await refreshProjects();
      router.push(`/projects/${data.project.id}`);
    } catch {
      setActionError("Koneksi gagal saat menyalin template.");
    } finally {
      setUsingTemplate(false);
    }
  };

  const handleDeleteCustom = async () => {
    if (!template?.isCustom) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/templates/${template.slug}`, {
        method: "DELETE",
      });
      if (res.ok) {
        router.push("/templates");
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(data.error || "Gagal menghapus template.");
      }
    } finally {
      setDeleting(false);
    }
  };

  const hasExtraContext = Boolean(template?.flow || template?.designSpec);

  const handleTabKeyDown = (
    e: React.KeyboardEvent,
    tab: "overview" | "install" | "prd" | "context"
  ) => {
    const order: Array<"overview" | "install" | "prd" | "context"> =
      hasExtraContext
        ? ["overview", "install", "prd", "context"]
        : ["overview", "install", "prd"];
    const idx = order.indexOf(tab);
    if (idx === -1) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setActiveTab(order[(idx + 1) % order.length]);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveTab(order[(idx - 1 + order.length) % order.length]);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-4">
        <div className="h-10 w-64 rounded bg-[var(--bg-surface)] animate-pulse" />
        <div className="h-64 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
      </div>
    );
  }

  if (loadError || !template) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-[var(--text-primary)]">
          Template tidak tersedia
        </h1>
        <p className="text-sm text-[var(--danger)]">
          {loadError || "Template tidak ditemukan."}
        </p>
        <AppLink
          href="/templates"
          className="inline-flex items-center min-h-[42px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)]"
        >
          Kembali ke Blueprints
        </AppLink>
      </div>
    );
  }

  const agentName = settings?.preferredAgent || "Antigravity";

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <AppLink
          href="/templates"
          className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent-text)]"
        >
          ← Kembali ke Blueprints
        </AppLink>
      </div>

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-[var(--text-primary)]">
              {template.title}
            </h1>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--accent-text)]">
              {template.isCustom
                ? "Template Saya"
                : template.category === "starter_stack"
                ? "Stack Blueprint"
                : "Aplikasi"}
            </span>
          </div>
          <p className="text-sm text-[var(--text-secondary)] max-w-2xl">
            {template.summary}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {template.stack.map((tech) => (
              <span
                key={tech}
                className="text-xs px-2.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
              >
                {tech}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={`/api/templates/${template.slug}/export`}
            download
            className="inline-flex items-center justify-center min-h-[40px] px-3.5 rounded-md text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] shrink-0 whitespace-nowrap"
          >
            Unduh JSON
          </a>
          <CopyButton
            text={template.installPrompt}
            label={`Salin Prompt Install`}
            variant="secondary"
          />
          <button
            type="button"
            disabled={usingTemplate}
            onClick={() => void handleUseTemplate()}
            className="min-h-[40px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 shrink-0 whitespace-nowrap"
          >
            {usingTemplate ? "Menyiapkan..." : "Gunakan di Planner"}
          </button>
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

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Detail blueprint"
        className="flex flex-nowrap overflow-x-auto max-w-full w-fit p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
      >
        <button
          type="button"
          role="tab"
          id="tpl-tab-overview"
          aria-selected={activeTab === "overview"}
          aria-controls="tpl-panel-overview"
          tabIndex={activeTab === "overview" ? 0 : -1}
          onClick={() => setActiveTab("overview")}
          onKeyDown={(e) => handleTabKeyDown(e, "overview")}
          className={`min-h-[38px] px-3.5 rounded-md text-xs font-semibold whitespace-nowrap ${
            activeTab === "overview"
              ? "bg-[var(--accent)] text-[var(--accent-fg)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          Ringkasan & Struktur
        </button>
        <button
          type="button"
          role="tab"
          id="tpl-tab-install"
          aria-selected={activeTab === "install"}
          aria-controls="tpl-panel-install"
          tabIndex={activeTab === "install" ? 0 : -1}
          onClick={() => setActiveTab("install")}
          onKeyDown={(e) => handleTabKeyDown(e, "install")}
          className={`min-h-[38px] px-3.5 rounded-md text-xs font-semibold whitespace-nowrap ${
            activeTab === "install"
              ? "bg-[var(--accent)] text-[var(--accent-fg)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          Prompt Install ({agentName})
        </button>
        <button
          type="button"
          role="tab"
          id="tpl-tab-prd"
          aria-selected={activeTab === "prd"}
          aria-controls="tpl-panel-prd"
          tabIndex={activeTab === "prd" ? 0 : -1}
          onClick={() => setActiveTab("prd")}
          onKeyDown={(e) => handleTabKeyDown(e, "prd")}
          className={`min-h-[38px] px-3.5 rounded-md text-xs font-semibold whitespace-nowrap ${
            activeTab === "prd"
              ? "bg-[var(--accent)] text-[var(--accent-fg)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          PRD & Task ({template.tasks.length})
        </button>
        {hasExtraContext && (
          <button
            type="button"
            role="tab"
            id="tpl-tab-context"
            aria-selected={activeTab === "context"}
            aria-controls="tpl-panel-context"
            tabIndex={activeTab === "context" ? 0 : -1}
            onClick={() => setActiveTab("context")}
            onKeyDown={(e) => handleTabKeyDown(e, "context")}
            className={`min-h-[38px] px-3.5 rounded-md text-xs font-semibold whitespace-nowrap ${
              activeTab === "context"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Flow & Design Spec
          </button>
        )}
      </div>

      {/* Panel 1: Ringkasan & Struktur */}
      <div
        role="tabpanel"
        id="tpl-panel-overview"
        aria-labelledby="tpl-tab-overview"
        hidden={activeTab !== "overview"}
        className="space-y-4"
      >
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Struktur Folder Acuan
            </h2>
            <span className="text-xs text-[var(--text-muted)]">
              Target: {template.recommendedTarget}
            </span>
          </div>
          <pre className="p-4 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-secondary)] overflow-x-auto">
            {template.folderTree}
          </pre>
        </div>

        {template.isCustom && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDeleteCustom()}
              className="min-h-[40px] px-4 rounded-md text-xs font-semibold border border-[var(--danger)]/50 text-[var(--danger)] hover:bg-[var(--danger-soft)]"
            >
              {deleting ? "Menghapus..." : "Hapus Template Saya"}
            </button>
          </div>
        )}
      </div>

      {/* Panel 2: Prompt Install */}
      <div
        role="tabpanel"
        id="tpl-panel-install"
        aria-labelledby="tpl-tab-install"
        hidden={activeTab !== "install"}
        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Prompt Install Siap Paste ke {agentName}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Buat folder kosong, buka di {agentName}, lalu tempel prompt ini
              untuk setup otomatis.
            </p>
          </div>
          <CopyButton
            text={template.installPrompt}
            label="Salin Prompt Install"
            variant="primary"
          />
        </div>
        <pre className="p-4 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap overflow-x-auto">
          {template.installPrompt}
        </pre>
      </div>

      {/* Panel 3: PRD & Task Bawaan */}
      <div
        role="tabpanel"
        id="tpl-panel-prd"
        aria-labelledby="tpl-tab-prd"
        hidden={activeTab !== "prd"}
        className="space-y-5"
      >
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Task Benchmark Bawaan ({template.tasks.length} task)
          </h2>
          {template.tasks.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Template ini belum memiliki task bawaan. Kamu tetap bisa pecah
              PRD menjadi task setelah klik Gunakan di Planner.
            </p>
          ) : (
            <div className="space-y-2">
              {template.tasks.map((t) => (
                <div
                  key={t.code}
                  className="p-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[var(--accent-text)]">
                        {t.code}
                      </span>
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {t.title}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {t.description}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--bg-surface-2)] text-[var(--text-secondary)] self-start">
                    {t.complexity.toUpperCase()} · {t.recommendedTier}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {template.prdSections.length > 0 && (
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-6">
            <h2 className="text-sm font-bold text-[var(--text-primary)] border-b border-[var(--border-subtle)] pb-2">
              PRD Bawaan ({template.prdSections.length} bagian)
            </h2>
            {template.prdSections.map((sec, idx) => (
              <section key={sec.id} className="space-y-2">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  <span className="font-mono text-[var(--accent-text)] mr-2">
                    0{idx + 1}
                  </span>
                  {sec.title}
                </h3>
                <div className="prd-prose min-w-0">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      table: ({ children, ...props }) => (
                        <div className="w-full overflow-x-auto my-3 rounded-md border border-[var(--border-subtle)]">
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
          </div>
        )}
      </div>

      {/* Panel 4: Flow & Design Spec */}
      {hasExtraContext && activeTab === "context" && (
        <div
          role="tabpanel"
          id="tpl-panel-context"
          aria-labelledby="tpl-tab-context"
          className="space-y-5"
        >
          {template.flow && (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    Snapshot App Flow & ERD (FLOW.md)
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {template.flow.summary}
                  </p>
                </div>
                <CopyButton
                  text={template.flow.markdown}
                  label="Salin FLOW.md"
                  variant="secondary"
                />
              </div>

              {template.flow.userFlowMermaid && (
                <MermaidDiagram
                  title="User Flow & Navigasi Layar (flowchart TD)"
                  code={template.flow.userFlowMermaid}
                />
              )}

              {template.flow.erdMermaid && (
                <MermaidDiagram
                  title="Database / Data Store ERD (erDiagram)"
                  code={template.flow.erdMermaid}
                />
              )}

              {template.flow.routeMapMarkdown && (
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Peta Rute & Halaman
                  </h3>
                  <div className="prd-prose min-w-0">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        table: ({ children, ...props }) => (
                          <div className="w-full overflow-x-auto my-2 rounded-md border border-[var(--border-subtle)]">
                            <table {...props} className="!my-0 !border-0">
                              {children}
                            </table>
                          </div>
                        ),
                      }}
                    >
                      {template.flow.routeMapMarkdown}
                    </ReactMarkdown>
                  </div>
                </div>
              )}

              {!template.flow.userFlowMermaid &&
                !template.flow.erdMermaid &&
                !template.flow.routeMapMarkdown &&
                template.flow.markdown && (
                  <div className="prd-prose min-w-0">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        table: ({ children, ...props }) => (
                          <div className="w-full overflow-x-auto my-2 rounded-md border border-[var(--border-subtle)]">
                            <table {...props} className="!my-0 !border-0">
                              {children}
                            </table>
                          </div>
                        ),
                      }}
                    >
                      {template.flow.markdown}
                    </ReactMarkdown>
                  </div>
                )}
            </div>
          )}

          {template.designSpec && (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                      Snapshot Design Spec (DESIGN.md)
                    </h2>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      Preset: {template.designSpec.stylePreset}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {template.designSpec.summary}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {template.designSpec.externalPrompt && (
                    <CopyButton
                      text={template.designSpec.externalPrompt}
                      label="Salin Prompt AI Pro"
                      variant="secondary"
                    />
                  )}
                  <CopyButton
                    text={template.designSpec.markdown}
                    label="Salin DESIGN.md"
                    variant="secondary"
                  />
                </div>
              </div>

              <div className="prd-prose min-w-0">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    table: ({ children, ...props }) => (
                      <div className="w-full overflow-x-auto my-3 rounded-md border border-[var(--border-subtle)]">
                        <table {...props} className="!my-0 !border-0">
                          {children}
                        </table>
                      </div>
                    ),
                  }}
                >
                  {template.designSpec.markdown}
                </ReactMarkdown>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TemplateDetailRoute() {
  const params = useParams<{ slug: string }>();
  return <TemplateDetailContent key={params.slug} slug={params.slug} />;
}

export default function TemplateDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
          <div className="h-64 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
        </div>
      }
    >
      <TemplateDetailRoute />
    </Suspense>
  );
}
