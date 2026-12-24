"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CopyButton } from "@/components/CopyButton";
import { PlusIcon, TrashIcon } from "@/components/Icons";
import { ProgressBanner } from "@/components/ProgressBanner";
import { buildUiToCodePrompt } from "@/lib/prompt-export";
import type { ClientProgressState } from "@/lib/sse-client";
import type {
  DesignDevice,
  DesignScreen,
  DesignStylePreset,
  PlannerProject,
  ProjectDesignSpecVersion,
} from "@/types/planner";

interface DesignCanvasPaneProps {
  project: PlannerProject;
  designs: DesignScreen[];
  designSpecs?: ProjectDesignSpecVersion[];
  latestPrdVersion?: number;
  suggestedScreens: string[];
  selectedDesignVersions: Record<string, number>;
  onSelectDesignVersion: (screenId: string, versionNumber: number) => void;
  preferredAgent: string;
  hasPrd: boolean;
  isBusy: boolean;
  isSpecBusy?: boolean;
  progress?: ClientProgressState | null;
  specProgress?: ClientProgressState | null;
  onGenerateDesignSpec?: (params: {
    stylePreset: DesignStylePreset;
    customInstruction?: string;
  }) => Promise<void>;
  onImportDesignSpec?: (params: {
    markdown: string;
    summary?: string;
    stylePreset?: DesignStylePreset;
  }) => Promise<boolean>;
  onImportExternalHtml?: (params: {
    screenId?: string;
    screenName?: string;
    device: DesignDevice;
    stylePreset: DesignStylePreset;
    html: string;
  }) => Promise<string | null>;
  onGenerateScreen: (params: {
    screenName: string;
    customInstruction?: string;
    device: DesignDevice;
    stylePreset: DesignStylePreset;
  }) => Promise<string | null>;
  onReviseScreen: (params: {
    screenId: string;
    instruction: string;
    device: DesignDevice;
    stylePreset: DesignStylePreset;
  }) => Promise<void>;
  onDeleteScreen: (screenId: string) => Promise<void>;
}

const ZOOM_STEPS = [50, 75, 85, 100];

const PREVIEW_CSP_META = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://cdn.tailwindcss.com; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src data: https:; connect-src 'none'; form-action 'none'; base-uri 'none';">`;

const PREVIEW_NAV_GUARD_SCRIPT = `${PREVIEW_CSP_META}<script>
(function() {
  function installSafeMemoryStorage(propName) {
    try {
      var s = window[propName];
      var t = '__ai_planner_test__';
      s.setItem(t, '1');
      s.removeItem(t);
    } catch (e) {
      var mem = Object.create(null);
      var polyfill = {
        getItem: function(k) { return Object.prototype.hasOwnProperty.call(mem, String(k)) ? mem[String(k)] : null; },
        setItem: function(k, v) { mem[String(k)] = String(v); },
        removeItem: function(k) { delete mem[String(k)]; },
        clear: function() { mem = Object.create(null); },
        key: function(i) { return Object.keys(mem)[i] || null; },
        get length() { return Object.keys(mem).length; }
      };
      try {
        Object.defineProperty(window, propName, { value: polyfill, configurable: true });
      } catch (_) {}
    }
  }
  installSafeMemoryStorage('localStorage');
  installSafeMemoryStorage('sessionStorage');
  function showPreviewToast(msg) {
    if (!document.body) return;
    var existing = document.getElementById('__ai_planner_preview_toast');
    if (existing) existing.remove();
    var el = document.createElement('div');
    el.id = '__ai_planner_preview_toast';
    el.textContent = msg;
    el.style.cssText = 'position:fixed;bottom:14px;left:50%;transform:translateX(-50%);z-index:99999;background:#181B21;color:#F3F4F6;border:1px solid #F97316;padding:8px 12px;border-radius:8px;font-size:12px;font-family:system-ui,sans-serif;box-shadow:0 8px 20px rgba(0,0,0,0.35);max-width:90%;text-align:center;';
    document.body.appendChild(el);
    setTimeout(function() { if (el.parentNode) el.remove(); }, 2600);
  }
  window.alert = function(msg) {
    showPreviewToast(String(msg || 'Aksi preview dijalankan'));
  };
  window.open = function() {
    showPreviewToast('Jendela baru ditahan di mode preview.');
    return null;
  };
  document.addEventListener('click', function(e) {
    var node = e.target && e.target.nodeType === 3 ? e.target.parentElement : e.target;
    var link = node && node.closest ? node.closest('a') : null;
    if (!link) return;
    var href = (link.getAttribute('href') || '').trim();
    if (href.startsWith('javascript:')) return;
    e.preventDefault();
    if (href.length > 1 && href.startsWith('#')) {
      var target = document.getElementById(href.slice(1));
      if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (href && href !== '#') {
      showPreviewToast('Navigasi "' + href + '" ditahan di preview. Gunakan + Tambah Layar untuk membuat layar ini.');
    }
  }, false);
  document.addEventListener('submit', function(e) {
    if (e.defaultPrevented) return;
    e.preventDefault();
    showPreviewToast('Submit form disimulasikan di mode preview.');
  }, false);
})();
</script>`;

function buildGuardedSrcDoc(rawHtml: string): string {
  if (!rawHtml) return "";
  if (/<head[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<head([^>]*)>/i, `<head$1>${PREVIEW_NAV_GUARD_SCRIPT}`);
  }
  if (/<\/body>/i.test(rawHtml)) {
    return rawHtml.replace(/<\/body>/i, `${PREVIEW_NAV_GUARD_SCRIPT}</body>`);
  }
  return `${PREVIEW_NAV_GUARD_SCRIPT}\n${rawHtml}`;
}

export function DesignCanvasPane({
  project,
  designs,
  designSpecs = [],
  latestPrdVersion = 0,
  suggestedScreens,
  selectedDesignVersions,
  onSelectDesignVersion,
  preferredAgent,
  hasPrd,
  isBusy,
  isSpecBusy = false,
  progress = null,
  specProgress = null,
  onGenerateDesignSpec,
  onImportDesignSpec,
  onImportExternalHtml,
  onGenerateScreen,
  onReviseScreen,
  onDeleteScreen,
}: DesignCanvasPaneProps) {
  const [designSubMode, setDesignSubMode] = useState<"spec" | "wireframe">(
    designs.length > 0 && designSpecs.length === 0 ? "wireframe" : "spec"
  );

  // Design Spec state
  const [selectedSpecVer, setSelectedSpecVer] = useState<number | null>(null);
  const [specStyle, setSpecStyle] = useState<DesignStylePreset>("auto");
  const [specNote, setSpecNote] = useState("");
  const [showSpecImportForm, setShowSpecImportForm] = useState(false);
  const [importSpecMarkdown, setImportSpecMarkdown] = useState("");
  const [importSpecSummary, setImportSpecSummary] = useState("");
  const [importSpecError, setImportSpecError] = useState<string | null>(null);

  // Wireframe & Preview HTML state
  const [selectedScreenId, setSelectedScreenId] = useState<string | null>(null);
  const [deviceOverride, setDeviceOverride] = useState<DesignDevice | null>(
    null
  );
  const [zoomPct, setZoomPct] = useState<number>(85);
  const [previewMode, setPreviewMode] = useState<"preview" | "code">("preview");
  const [mobileSubTab, setMobileSubTab] = useState<"canvas" | "chat">("canvas");
  const [iframeResetCounter, setIframeResetCounter] = useState(0);
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);
  const [canvasWidth, setCanvasWidth] = useState(0);

  // New wireframe screen state
  const [showNewScreenForm, setShowNewScreenForm] = useState(false);
  const [newScreenName, setNewScreenName] = useState("Beranda");
  const [newScreenNote, setNewScreenNote] = useState("");
  const [newDevice, setNewDevice] = useState<DesignDevice>("mobile");
  const [newStyle, setNewStyle] = useState<DesignStylePreset>("auto");

  // External HTML import state
  const [showImportForm, setShowImportForm] = useState(false);
  const [importTargetMode, setImportTargetMode] = useState<"new" | "append">(
    "new"
  );
  const [importScreenName, setImportScreenName] = useState("Beranda Pro");
  const [importHtml, setImportHtml] = useState("");
  const [importDevice, setImportDevice] = useState<DesignDevice>("mobile");

  // Revision form state
  const [revisionInput, setRevisionInput] = useState("");
  const [revisionStyle, setRevisionStyle] = useState<DesignStylePreset | null>(
    null
  );

  useEffect(() => {
    const el = canvasWrapperRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateWidth = () => setCanvasWidth(el.clientWidth);
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [designs.length, previewMode, designSubMode]);

  const activeSpec = useMemo(() => {
    if (designSpecs.length === 0) return undefined;
    if (selectedSpecVer) {
      return (
        designSpecs.find((s) => s.versionNumber === selectedSpecVer) ||
        designSpecs[0]
      );
    }
    return designSpecs[0];
  }, [designSpecs, selectedSpecVer]);

  const isSpecOutdated =
    Boolean(activeSpec) &&
    latestPrdVersion > 0 &&
    (activeSpec?.prdVersionNumber || 0) < latestPrdVersion;

  const activeScreen =
    designs.find((d) => d.id === selectedScreenId) || designs[0];

  const activeVersion = useMemo(() => {
    if (!activeScreen) return undefined;
    const chosenVer = selectedDesignVersions[activeScreen.id];
    return (
      (chosenVer
        ? activeScreen.versions.find((v) => v.versionNumber === chosenVer)
        : undefined) || activeScreen.versions[0]
    );
  }, [activeScreen, selectedDesignVersions]);

  const guardedSrcDoc = useMemo(
    () => buildGuardedSrcDoc(activeVersion?.html || ""),
    [activeVersion]
  );

  const effectiveDevice: DesignDevice =
    deviceOverride || activeScreen?.device || "mobile";
  const effectiveStyle: DesignStylePreset =
    revisionStyle || activeScreen?.stylePreset || "auto";

  const uiToCodePrompt = useMemo(() => {
    if (!activeScreen || !activeVersion) return "";
    return buildUiToCodePrompt({
      project,
      screen: activeScreen,
      version: activeVersion,
      preferredAgent,
    });
  }, [project, activeScreen, activeVersion, preferredAgent]);

  const handleCreateScreen = async (
    name: string,
    instruction?: string,
    deviceChoice = newDevice,
    styleChoice = newStyle
  ) => {
    const id = await onGenerateScreen({
      screenName: name.trim() || "Beranda",
      customInstruction: instruction,
      device: deviceChoice,
      stylePreset: styleChoice,
    });
    if (id) {
      setSelectedScreenId(id);
      setDeviceOverride(null);
      setRevisionStyle(null);
      setShowNewScreenForm(false);
      setNewScreenName("");
      setNewScreenNote("");
      setDesignSubMode("wireframe");
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportExternalHtml || !importHtml.trim()) return;
    const importedId = await onImportExternalHtml({
      screenId:
        importTargetMode === "append" && activeScreen
          ? activeScreen.id
          : undefined,
      screenName: importScreenName.trim() || "Layar Eksternal",
      device: importDevice,
      stylePreset: "auto",
      html: importHtml.trim(),
    });
    if (importedId) {
      setSelectedScreenId(importedId);
      setImportHtml("");
      setShowImportForm(false);
      setDesignSubMode("wireframe");
    }
  };

  const handleRevise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeScreen || !revisionInput.trim()) return;
    await onReviseScreen({
      screenId: activeScreen.id,
      instruction: revisionInput.trim(),
      device: effectiveDevice,
      stylePreset: effectiveStyle,
    });
    setRevisionInput("");
    setMobileSubTab("canvas");
  };

  const handleSpecFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setImportSpecError(null);
    if (file.size > 200_000) {
      setImportSpecError("Ukuran file DESIGN.md melebihi batas 200 KB.");
      input.value = "";
      return;
    }
    try {
      const text = await file.text();
      setImportSpecMarkdown(text);
    } catch {
      setImportSpecError("Gagal membaca file Markdown.");
    } finally {
      input.value = "";
    }
  };

  const handleSpecImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportDesignSpec) return;
    const trimmed = importSpecMarkdown.trim();
    if (trimmed.length < 30) {
      setImportSpecError("Isi DESIGN.md wajib diisi (minimal 30 karakter).");
      return;
    }
    setImportSpecError(null);
    const ok = await onImportDesignSpec({
      markdown: trimmed,
      summary: importSpecSummary.trim() || undefined,
      stylePreset: specStyle,
    });
    if (ok) {
      setImportSpecMarkdown("");
      setImportSpecSummary("");
      setShowSpecImportForm(false);
      setSelectedSpecVer(null);
    }
  };

  const renderSpecImportPanel = () => {
    if (!showSpecImportForm || !onImportDesignSpec) return null;
    return (
      <form
        onSubmit={(e) => void handleSpecImportSubmit(e)}
        className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Impor / Paste DESIGN.md Final
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Simpan balik Design System buatan coding agent (Antigravity / Claude Pro / Stitch) sebagai versi baru di riwayat proyek.
            </p>
          </div>
          <label className="inline-flex items-center justify-center min-h-[36px] px-3 rounded-md text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] cursor-pointer shrink-0 whitespace-nowrap">
            <span>Pilih File .md</span>
            <input
              type="file"
              accept=".md,.markdown,.txt,text/markdown,text/plain"
              onChange={(e) => void handleSpecFileChange(e)}
              className="sr-only"
            />
          </label>
        </div>

        <input
          type="text"
          value={importSpecSummary}
          onChange={(e) => setImportSpecSummary(e.target.value)}
          placeholder="Ringkasan singkat (opsional), misal: Design System final dari Claude + antislop"
          aria-label="Ringkasan DESIGN.md impor"
          className="w-full min-h-[38px] px-3 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />

        <textarea
          value={importSpecMarkdown}
          onChange={(e) => setImportSpecMarkdown(e.target.value)}
          rows={7}
          placeholder="# Design System: Nama Proyek&#10;&#10;Tempel isi DESIGN.md final buatan agent atau hasil skill desain..."
          aria-label="Isi Markdown DESIGN.md"
          className="w-full p-3 rounded-md text-xs font-mono bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />

        {importSpecError && (
          <p role="alert" className="text-xs font-medium text-[var(--danger)]">
            {importSpecError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setShowSpecImportForm(false);
              setImportSpecError(null);
            }}
            className="min-h-[36px] px-3.5 rounded-md text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={isSpecBusy}
            className="min-h-[36px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
          >
            {isSpecBusy ? "Menyimpan..." : "Simpan sebagai DESIGN.md Baru"}
          </button>
        </div>
      </form>
    );
  };

  const frameWidthPx = effectiveDevice === "mobile" ? 390 : 1080;
  const frameHeightPx = effectiveDevice === "mobile" ? 720 : 660;
  const baseScale = zoomPct / 100;
  const scale =
    canvasWidth > 0 && effectiveDevice === "mobile"
      ? Math.min(baseScale, Math.max(0.5, (canvasWidth - 32) / frameWidthPx))
      : baseScale;

  return (
    <div className="space-y-4">
      {/* Top Design Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Mode Desain UI"
          className="flex flex-wrap sm:flex-nowrap max-w-full w-fit sm:shrink-0 p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={designSubMode === "spec"}
            onClick={() => setDesignSubMode("spec")}
            className={`min-h-[40px] sm:min-h-[38px] px-3 sm:px-3.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              designSubMode === "spec"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <span className="sm:hidden">UX Brief ({designSpecs.length})</span>
            <span className="hidden sm:inline">UX Brief & DESIGN.md ({designSpecs.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={designSubMode === "wireframe"}
            onClick={() => setDesignSubMode("wireframe")}
            className={`min-h-[40px] sm:min-h-[38px] px-3 sm:px-3.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              designSubMode === "wireframe"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <span className="sm:hidden">Wireframe HTML ({designs.length})</span>
            <span className="hidden sm:inline">Quick Wireframe & Preview HTML ({designs.length})</span>
          </button>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          {designSubMode === "spec"
            ? "Susun UX Brief (visual diserahkan penuh ke skill desain agent-mu) atau impor DESIGN.md final buatan agent."
            : "Uji alur klik cepat di sandbox atau tempel HTML eksternal hasil AI Pro."}
        </p>
      </div>

      {/* MODE 1: DESIGN SPEC (DESIGN.md + EXTERNAL PROMPT) */}
      {designSubMode === "spec" && (
        <div className="space-y-4">
          {isSpecOutdated && activeSpec && (
            <div
              role="status"
              className="rounded-lg border border-[var(--warning)]/40 bg-[var(--warning-soft)] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <p className="text-xs text-[var(--text-primary)]">
                PRD sudah naik ke <strong>Versi {latestPrdVersion}</strong>, sedangkan DESIGN.md ini dibuat dari{" "}
                <strong>PRD v{activeSpec.prdVersionNumber}</strong>.
              </p>
              {onGenerateDesignSpec && (
                <button
                  type="button"
                  disabled={isSpecBusy}
                  onClick={() =>
                    void onGenerateDesignSpec({
                      stylePreset: activeSpec.stylePreset,
                      customInstruction: `Sinkronkan DESIGN.md dengan pembaruan PRD v${latestPrdVersion}`,
                    }).then(() => setSelectedSpecVer(null))
                  }
                  className="min-h-[34px] px-3 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
                >
                  {isSpecBusy ? "Menyinkronkan..." : "Sinkronkan DESIGN.md"}
                </button>
              )}
            </div>
          )}

          {!activeSpec ? (
            <div className="space-y-4 max-w-2xl mx-auto">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 space-y-5">
                <div className="space-y-1.5">
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">
                    UX & UI Brief: Visual Diserahkan ke Agent (DESIGN.md)
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                    AI-Planner menyusun inventaris layar, hierarki informasi, state matrix, dan micro-copy Bahasa Indonesia tanpa mengunci palet warna atau font slop. Keputusan visual diserahkan penuh ke coding agent kamu (<strong>Antigravity, Claude Code, Claude Pro, Stitch, atau v0</strong>) agar bebas memakai skill desainnya (<code>antislop</code>, <code>impeccable</code>, <code>ui-ux-pro-max</code>, dll.).
                  </p>
                </div>

                {onGenerateDesignSpec && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void onGenerateDesignSpec({
                        stylePreset: specStyle,
                        customInstruction: specNote,
                      }).then(() => {
                        setSpecNote("");
                        setSelectedSpecVer(null);
                      });
                    }}
                    className="space-y-4"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="spec-style-init"
                          className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                        >
                          Nuansa domain (opsional)
                        </label>
                        <select
                          id="spec-style-init"
                          value={specStyle}
                          onChange={(e) =>
                            setSpecStyle(e.target.value as DesignStylePreset)
                          }
                          className="w-full py-2.5 px-3 rounded-md text-sm bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                        >
                          <option value="auto">Otomatis dari Domain PRD</option>
                          <option value="clean">Nuansa Bersih & Lega</option>
                          <option value="dark">Nuansa Gelap Workbench</option>
                          <option value="editorial">Nuansa Hangat Editorial</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="spec-note-init"
                          className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                        >
                          Catatan preferensi (opsional)
                        </label>
                        <input
                          id="spec-note-init"
                          type="text"
                          value={specNote}
                          onChange={(e) => setSpecNote(e.target.value)}
                          placeholder="Biarkan kosong agar 100% diserahkan ke agent, atau tulis preferensi khusus"
                          className="w-full min-h-[40px] px-3 rounded-md text-sm bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="submit"
                        disabled={isSpecBusy}
                        className="min-h-[42px] px-5 rounded-md text-sm font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
                      >
                        {isSpecBusy
                          ? "Menyusun UX Brief..."
                          : "Generate UX Brief (DESIGN.md)"}
                      </button>
                      {onImportDesignSpec && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowSpecImportForm((prev) => !prev);
                            setImportSpecError(null);
                          }}
                          className="min-h-[42px] px-4 rounded-md text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] whitespace-nowrap"
                        >
                          {showSpecImportForm
                            ? "Tutup Impor"
                            : "Impor / Paste DESIGN.md"}
                        </button>
                      )}
                    </div>

                    {isSpecBusy && (
                      <ProgressBanner
                        progress={specProgress}
                        fallbackLabel="Menyusun UX & UI Brief (DESIGN.md)..."
                        compact
                      />
                    )}
                  </form>
                )}
              </div>

              {renderSpecImportPanel()}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Top Spec Bar */}
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  <label htmlFor="spec-version-select" className="sr-only">
                    Pilih versi Design Spec
                  </label>
                  <select
                    id="spec-version-select"
                    value={activeSpec.versionNumber}
                    onChange={(e) => setSelectedSpecVer(Number(e.target.value))}
                    className="py-2 px-3 rounded-md text-xs font-semibold bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  >
                    {designSpecs.map((s) => (
                      <option key={s.id} value={s.versionNumber}>
                        DESIGN.md v{s.versionNumber} (PRD v{s.prdVersionNumber})
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-[var(--text-secondary)] truncate max-w-xl">
                    {activeSpec.summary}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onImportDesignSpec && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowSpecImportForm((prev) => !prev);
                        setImportSpecError(null);
                      }}
                      className="inline-flex items-center min-h-[38px] px-3 rounded-md text-xs font-semibold shrink-0 whitespace-nowrap border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                    >
                      {showSpecImportForm
                        ? "Tutup Impor"
                        : "Impor / Paste DESIGN.md"}
                    </button>
                  )}
                  <a
                    href={`/api/projects/${project.id}/export?format=design-spec`}
                    className="inline-flex items-center min-h-[38px] px-3 rounded-md text-xs font-medium shrink-0 whitespace-nowrap border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                  >
                    Unduh DESIGN.md
                  </a>
                  <CopyButton
                    text={activeSpec.markdown}
                    label="Salin DESIGN.md"
                  />
                  <CopyButton
                    text={activeSpec.externalPrompt}
                    label="Salin Prompt ke Agent"
                    variant="primary"
                  />
                </div>
              </div>

              {renderSpecImportPanel()}

              {/* Regenerate Spec Form */}
              {onGenerateDesignSpec && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void onGenerateDesignSpec({
                      stylePreset: specStyle,
                      customInstruction: specNote,
                    }).then(() => {
                      setSpecNote("");
                      setSelectedSpecVer(null);
                    });
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 flex flex-col sm:flex-row gap-2"
                >
                  <label htmlFor="spec-style-regen" className="sr-only">
                    Gaya visual
                  </label>
                  <select
                    id="spec-style-regen"
                    value={specStyle}
                    onChange={(e) =>
                      setSpecStyle(e.target.value as DesignStylePreset)
                    }
                    className="sm:w-48 py-2 px-2.5 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  >
                    <option value="auto">Nuansa: Otomatis</option>
                    <option value="clean">Nuansa Bersih</option>
                    <option value="dark">Nuansa Gelap</option>
                    <option value="editorial">Nuansa Editorial</option>
                  </select>
                  <label htmlFor="spec-note-regen" className="sr-only">
                    Instruksi pembaruan UX Brief
                  </label>
                  <input
                    id="spec-note-regen"
                    type="text"
                    value={specNote}
                    onChange={(e) => setSpecNote(e.target.value)}
                    placeholder="Tambah layar, revisi hierarki/state matrix, atau preferensi khusus..."
                    className="flex-1 min-h-[38px] px-3 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  />
                  <button
                    type="submit"
                    disabled={isSpecBusy}
                    className="min-h-[38px] px-4 rounded-md text-xs font-semibold shrink-0 whitespace-nowrap border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] disabled:opacity-60"
                  >
                    {isSpecBusy ? "Memperbarui..." : "Generate Ulang"}
                  </button>
                </form>
              )}

              {isSpecBusy && (
                <ProgressBanner
                  progress={specProgress}
                  fallbackLabel="Memperbarui DESIGN.md..."
                  compact
                />
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Left: Copy-paste External AI Pro Prompt */}
                <section className="lg:col-span-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        Prompt Siap Paste (AI Pro)
                      </h3>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Tempel di Claude Pro, Stitch, v0, atau Antigravity. Lalu tempel HTML hasilnya di tab Quick Wireframe & Preview HTML.
                      </p>
                    </div>
                  </div>
                  <pre className="p-3 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-secondary)] whitespace-pre-wrap overflow-auto max-h-[460px]">
                    {activeSpec.externalPrompt}
                  </pre>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDesignSubMode("wireframe");
                        setShowImportForm(true);
                      }}
                      className="min-h-[36px] px-3 rounded-md text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                    >
                      Tempel HTML Hasil AI
                    </button>
                    <CopyButton
                      text={activeSpec.externalPrompt}
                      label="Salin Prompt Desain"
                      variant="primary"
                    />
                  </div>
                </section>

                {/* Right: Rendered DESIGN.md */}
                <section className="lg:col-span-7 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 min-w-0">
                  <div className="prd-prose min-w-0">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {activeSpec.markdown}
                    </ReactMarkdown>
                  </div>
                </section>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 2: QUICK WIREFRAME & EXTERNAL HTML PREVIEW */}
      {designSubMode === "wireframe" && designs.length === 0 && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 max-w-2xl mx-auto space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Quick Wireframe & Preview HTML
              </h2>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                {hasPrd
                  ? "Buat wireframe HTML interaktif cepat dari PRD, atau tempel kode HTML dari Claude Pro / v0 / Stitch."
                  : "Buat wireframe HTML interaktif cepat atau tempel kode HTML eksternal."}
              </p>
            </div>
            {onImportExternalHtml && (
              <button
                type="button"
                onClick={() => setShowImportForm((v) => !v)}
                className="min-h-[38px] px-3 rounded-md text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
              >
                {showImportForm ? "Tutup Form Import" : "Tempel HTML Eksternal"}
              </button>
            )}
          </div>

          {showImportForm && onImportExternalHtml ? (
            <form onSubmit={(e) => void handleImportSubmit(e)} className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="import-init-name"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Nama layar
                  </label>
                  <input
                    id="import-init-name"
                    type="text"
                    value={importScreenName}
                    onChange={(e) => setImportScreenName(e.target.value)}
                    placeholder="Beranda Pro"
                    className="w-full min-h-[38px] px-3 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="import-init-device"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Viewport
                  </label>
                  <select
                    id="import-init-device"
                    value={importDevice}
                    onChange={(e) =>
                      setImportDevice(e.target.value as DesignDevice)
                    }
                    className="w-full py-2 px-3 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  >
                    <option value="mobile">HP (390px)</option>
                    <option value="desktop">Desktop (1280px)</option>
                  </select>
                </div>
              </div>
              <div>
                <label
                  htmlFor="import-init-html"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Tempel kode HTML lengkap dari Claude / v0 / Stitch
                </label>
                <textarea
                  id="import-init-html"
                  rows={7}
                  value={importHtml}
                  onChange={(e) => setImportHtml(e.target.value)}
                  placeholder="<!DOCTYPE html>..."
                  className="w-full p-3 rounded-md text-xs font-mono bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                />
              </div>
              <button
                type="submit"
                disabled={isBusy || importHtml.trim().length < 20}
                className="min-h-[40px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {isBusy ? "Menyimpan..." : "Simpan & Preview HTML"}
              </button>
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleCreateScreen(
                  newScreenName || "Beranda",
                  newScreenNote
                );
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="init-screen-name"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Nama layar pertama
                  </label>
                  <input
                    id="init-screen-name"
                    type="text"
                    value={newScreenName}
                    onChange={(e) => setNewScreenName(e.target.value)}
                    placeholder="Beranda"
                    className="w-full min-h-[40px] px-3 rounded-md text-sm bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="init-screen-style"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Gaya visual
                  </label>
                  <select
                    id="init-screen-style"
                    value={newStyle}
                    onChange={(e) =>
                      setNewStyle(e.target.value as DesignStylePreset)
                    }
                    className="w-full py-2.5 px-3 rounded-md text-sm bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  >
                    <option value="auto">Otomatis dari PRD</option>
                    <option value="clean">Clean Minimal</option>
                    <option value="dark">Dark Workbench</option>
                    <option value="editorial">Warm Editorial</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="init-screen-note"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Catatan fokus (opsional)
                </label>
                <input
                  id="init-screen-note"
                  type="text"
                  value={newScreenNote}
                  onChange={(e) => setNewScreenNote(e.target.value)}
                  placeholder="Misal: tonjolkan filter SKKM dan daftar event minggu ini"
                  className="w-full min-h-[40px] px-3 rounded-md text-sm bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div
                  role="radiogroup"
                  aria-label="Perangkat target"
                  className="inline-flex p-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={newDevice === "mobile"}
                    onClick={() => setNewDevice("mobile")}
                    className={`min-h-[36px] px-3.5 rounded text-xs font-semibold ${
                      newDevice === "mobile"
                        ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    HP (390px)
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={newDevice === "desktop"}
                    onClick={() => setNewDevice("desktop")}
                    className={`min-h-[36px] px-3.5 rounded text-xs font-semibold ${
                      newDevice === "desktop"
                        ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    Desktop (1280px)
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="min-h-[42px] px-5 rounded-md text-sm font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
                >
                  {isBusy ? "Merancang Wireframe..." : "Buat Quick Wireframe"}
                </button>
              </div>

              {isBusy && (
                <ProgressBanner
                  progress={progress}
                  fallbackLabel="Merancang wireframe HTML interaktif..."
                  compact
                />
              )}
            </form>
          )}
        </div>
      )}

      {designSubMode === "wireframe" && designs.length > 0 && (
        <div className="space-y-4">
          {/* Screen Switcher Strip */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {designs.map((screen) => {
                  const active = screen.id === activeScreen?.id;
                  return (
                    <div
                      key={screen.id}
                      className={`inline-flex items-center rounded-md border transition-colors ${
                        active
                          ? "border-[var(--accent-text)] bg-[var(--accent-soft)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedScreenId(screen.id);
                          setDeviceOverride(null);
                          setRevisionStyle(null);
                        }}
                        className={`min-h-[38px] px-3 text-xs font-semibold ${
                          active
                            ? "text-[var(--accent-text)]"
                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {screen.name}
                      </button>
                      {designs.length > 1 && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void onDeleteScreen(screen.id)}
                          aria-label={`Hapus layar ${screen.name}`}
                          className="min-h-[38px] px-2 text-[var(--text-muted)] hover:text-[var(--danger)] border-l border-[var(--border-subtle)]"
                        >
                          <TrashIcon className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setNewScreenName("");
                    setShowImportForm(false);
                    setShowNewScreenForm((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-md text-xs font-semibold border border-dashed border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                >
                  <PlusIcon className="w-3.5 h-3.5" />
                  <span>Tambah Layar</span>
                </button>

                {onImportExternalHtml && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewScreenForm(false);
                      setShowImportForm((v) => !v);
                    }}
                    className="inline-flex items-center min-h-[38px] px-3 rounded-md text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                  >
                    Tempel HTML Eksternal
                  </button>
                )}
              </div>
            </div>

            {/* External HTML Import Form */}
            {showImportForm && onImportExternalHtml && (
              <form
                onSubmit={(e) => void handleImportSubmit(e)}
                className="pt-3 border-t border-[var(--border-subtle)] space-y-3"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                    <input
                      type="radio"
                      name="import-target"
                      checked={importTargetMode === "new"}
                      onChange={() => setImportTargetMode("new")}
                      className="accent-[var(--accent)]"
                    />
                    <span>Sebagai Layar Baru</span>
                  </label>
                  {activeScreen && (
                    <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                      <input
                        type="radio"
                        name="import-target"
                        checked={importTargetMode === "append"}
                        onChange={() => setImportTargetMode("append")}
                        className="accent-[var(--accent)]"
                      />
                      <span>Versi Baru untuk &ldquo;{activeScreen.name}&rdquo;</span>
                    </label>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {importTargetMode === "new" && (
                    <input
                      type="text"
                      value={importScreenName}
                      onChange={(e) => setImportScreenName(e.target.value)}
                      placeholder="Nama layar (misal: Beranda Claude)"
                      className="min-h-[38px] px-3 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                    />
                  )}
                  <select
                    value={importDevice}
                    onChange={(e) =>
                      setImportDevice(e.target.value as DesignDevice)
                    }
                    className="py-2 px-3 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  >
                    <option value="mobile">Viewport: HP (390px)</option>
                    <option value="desktop">Viewport: Desktop (1280px)</option>
                  </select>
                </div>

                <textarea
                  rows={5}
                  value={importHtml}
                  onChange={(e) => setImportHtml(e.target.value)}
                  placeholder="Tempel kode HTML lengkap dari Claude Pro / Google AI Studio / Stitch / v0..."
                  className="w-full p-3 rounded-md text-xs font-mono bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={isBusy || importHtml.trim().length < 20}
                    className="min-h-[38px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    {isBusy ? "Menyimpan..." : "Simpan & Preview HTML"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowImportForm(false)}
                    className="min-h-[38px] px-3 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Batal
                  </button>
                </div>
              </form>
            )}

            {/* Add New Screen Form + Suggested Chips */}
            {showNewScreenForm && (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                {suggestedScreens.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-[var(--text-muted)] mr-1">
                      Saran layar:
                    </span>
                    {suggestedScreens
                      .filter(
                        (s) =>
                          !designs.some(
                            (d) => d.name.toLowerCase() === s.toLowerCase()
                          )
                      )
                      .map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleCreateScreen(
                              suggestion,
                              undefined,
                              effectiveDevice,
                              effectiveStyle
                            )
                          }
                          className="min-h-[32px] px-2.5 rounded text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                        >
                          + {suggestion}
                        </button>
                      ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newScreenName.trim()) return;
                    void handleCreateScreen(
                      newScreenName,
                      newScreenNote,
                      effectiveDevice,
                      effectiveStyle
                    );
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <label htmlFor="add-screen-name" className="sr-only">
                    Nama layar baru
                  </label>
                  <input
                    id="add-screen-name"
                    type="text"
                    value={newScreenName}
                    onChange={(e) => setNewScreenName(e.target.value)}
                    placeholder="Nama layar baru (misal: Detail Event)"
                    className="sm:w-56 min-h-[38px] px-3 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  />
                  <label htmlFor="add-screen-note" className="sr-only">
                    Deskripsi layar baru
                  </label>
                  <input
                    id="add-screen-note"
                    type="text"
                    value={newScreenNote}
                    onChange={(e) => setNewScreenNote(e.target.value)}
                    placeholder="Fokus komponen di layar ini (opsional)..."
                    className="flex-1 min-h-[38px] px-3 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  />
                  <button
                    type="submit"
                    disabled={isBusy || !newScreenName.trim()}
                    className="min-h-[38px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    {isBusy ? "Membuat..." : "Generate Wireframe"}
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Mobile Switcher */}
          <div className="lg:hidden flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileSubTab("canvas")}
              aria-pressed={mobileSubTab === "canvas"}
              className={`flex-1 min-h-[40px] rounded-md text-xs font-semibold border ${
                mobileSubTab === "canvas"
                  ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
              }`}
            >
              Kanvas Preview
            </button>
            <button
              type="button"
              onClick={() => setMobileSubTab("chat")}
              aria-pressed={mobileSubTab === "chat"}
              className={`flex-1 min-h-[40px] rounded-md text-xs font-semibold border ${
                mobileSubTab === "chat"
                  ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
              }`}
            >
              Iterasi Wireframe
            </button>
          </div>

          {/* Main Split Design Area */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left: Revision Chat & Style */}
            <section
              aria-label="Iterasi desain"
              className={`lg:col-span-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4 ${
                mobileSubTab === "chat" ? "block" : "hidden lg:block"
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Iterasi: {activeScreen?.name}
                </h2>
                <span className="text-xs text-[var(--text-muted)]">
                  {activeScreen?.versions.length || 0} versi
                </span>
              </div>

              {/* Version Log */}
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {activeScreen?.versions.map((ver) => {
                  const selected =
                    ver.versionNumber === activeVersion?.versionNumber;
                  return (
                    <button
                      key={ver.id}
                      type="button"
                      onClick={() => {
                        if (activeScreen) {
                          onSelectDesignVersion(
                            activeScreen.id,
                            ver.versionNumber
                          );
                        }
                      }}
                      className={`w-full text-left p-2.5 rounded-md border text-xs transition-colors ${
                        selected
                          ? "border-[var(--accent-text)] bg-[var(--accent-soft)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold text-[var(--text-primary)]">
                        <span>Versi {ver.versionNumber}</span>
                        <span className="text-[10px] font-normal text-[var(--text-muted)]">
                          {new Date(ver.createdAt).toLocaleTimeString("id-ID", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <p className="text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                        {ver.summary}
                      </p>
                    </button>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => void handleRevise(e)}
                className="space-y-3 pt-2 border-t border-[var(--border-subtle)]"
              >
                <div>
                  <label
                    htmlFor="revise-style-select"
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Gaya visual
                  </label>
                  <select
                    id="revise-style-select"
                    value={effectiveStyle}
                    onChange={(e) =>
                      setRevisionStyle(e.target.value as DesignStylePreset)
                    }
                    className="w-full py-2 px-2.5 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  >
                    <option value="auto">Otomatis</option>
                    <option value="clean">Clean Minimal</option>
                    <option value="dark">Dark Workbench</option>
                    <option value="editorial">Warm Editorial</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="design-revision-input"
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Minta perubahan wireframe
                  </label>
                  <textarea
                    id="design-revision-input"
                    rows={3}
                    disabled={isBusy}
                    value={revisionInput}
                    onChange={(e) => setRevisionInput(e.target.value)}
                    placeholder="Misal: tambah tab filter, rapikan jarak antar kartu, atau ubah jadi 2 kolom..."
                    className="w-full p-2.5 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isBusy || !revisionInput.trim()}
                  className="w-full min-h-[40px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {isBusy ? "Memperbarui Wireframe..." : "Perbarui Wireframe"}
                </button>

                {isBusy && (
                  <ProgressBanner
                    progress={progress}
                    fallbackLabel="Memperbarui wireframe HTML..."
                    compact
                  />
                )}
              </form>
            </section>

            {/* Right: Preview Canvas + Handoff */}
            <section
              aria-label="Kanvas preview desain"
              className={`lg:col-span-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden min-w-0 ${
                mobileSubTab === "canvas" ? "block" : "hidden lg:block"
              }`}
            >
              {isBusy && (
                <div className="px-4 pt-3">
                  <ProgressBanner
                    progress={progress}
                    fallbackLabel="Menyusun pembaruan prototipe..."
                    compact
                  />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-subtle)]">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="radiogroup"
                    aria-label="Viewport preview"
                    className="inline-flex p-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={effectiveDevice === "mobile"}
                      onClick={() => setDeviceOverride("mobile")}
                      className={`min-h-[34px] px-2.5 rounded text-xs font-semibold ${
                        effectiveDevice === "mobile"
                          ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      HP
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={effectiveDevice === "desktop"}
                      onClick={() => setDeviceOverride("desktop")}
                      className={`min-h-[34px] px-2.5 rounded text-xs font-semibold ${
                        effectiveDevice === "desktop"
                          ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      Desktop
                    </button>
                  </div>

                  <div className="inline-flex items-center gap-1 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-md px-1.5 py-0.5">
                    <label htmlFor="design-zoom-select" className="sr-only">
                      Zoom preview
                    </label>
                    <select
                      id="design-zoom-select"
                      value={zoomPct}
                      onChange={(e) => setZoomPct(Number(e.target.value))}
                      className="py-1.5 px-1.5 bg-transparent text-xs font-mono text-[var(--text-primary)]"
                    >
                      {ZOOM_STEPS.map((z) => (
                        <option
                          key={z}
                          value={z}
                          className="bg-[var(--bg-surface)]"
                        >
                          {z}%
                        </option>
                      ))}
                    </select>
                  </div>

                  <div
                    role="radiogroup"
                    aria-label="Mode kanvas"
                    className="inline-flex p-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={previewMode === "preview"}
                      onClick={() => setPreviewMode("preview")}
                      className={`min-h-[34px] px-2.5 rounded text-xs font-medium ${
                        previewMode === "preview"
                          ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={previewMode === "code"}
                      onClick={() => setPreviewMode("code")}
                      className={`min-h-[34px] px-2.5 rounded text-xs font-medium ${
                        previewMode === "code"
                          ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      HTML
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {previewMode === "preview" && (
                    <button
                      type="button"
                      onClick={() => setIframeResetCounter((n) => n + 1)}
                      className="min-h-[38px] px-2.5 rounded-md text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Reset
                    </button>
                  )}
                  {activeScreen && activeVersion && (
                    <a
                      href={`/api/projects/${project.id}/export?format=design-html&screenId=${activeScreen.id}&version=${activeVersion.versionNumber}`}
                      className="inline-flex items-center min-h-[38px] px-3 rounded-md text-xs font-medium whitespace-nowrap border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                    >
                      Unduh .html
                    </a>
                  )}
                  {uiToCodePrompt && (
                    <CopyButton
                      text={uiToCodePrompt}
                      label="Salin Prompt UI-to-Code"
                      variant="primary"
                    />
                  )}
                </div>
              </div>

              {/* Canvas Body */}
              {previewMode === "code" ? (
                <div className="p-4 space-y-2 bg-[var(--bg-canvas)]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-[var(--text-muted)]">
                      {activeScreen?.slug}.html (v{activeVersion?.versionNumber})
                    </span>
                    <CopyButton
                      text={activeVersion?.html || ""}
                      label="Salin HTML"
                    />
                  </div>
                  <pre className="p-3 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-secondary)] overflow-auto max-h-[600px] whitespace-pre-wrap">
                    {activeVersion?.html || ""}
                  </pre>
                </div>
              ) : (
                <div
                  ref={canvasWrapperRef}
                  className="bg-[var(--bg-canvas)] p-4 sm:p-6 overflow-auto min-h-[540px] flex justify-center items-start"
                >
                  <div
                    style={{
                      width: `${Math.round(frameWidthPx * scale)}px`,
                      height: `${Math.round(frameHeightPx * scale)}px`,
                    }}
                    className="shrink-0 relative"
                  >
                    <div
                      style={{
                        width: `${frameWidthPx}px`,
                        height: `${frameHeightPx}px`,
                        transform: `scale(${scale})`,
                        transformOrigin: "top left",
                      }}
                      className="rounded-xl border border-[var(--border-strong)] bg-white overflow-hidden shadow-lg"
                    >
                      <iframe
                        key={`${activeScreen?.id}-${activeVersion?.versionNumber}-${iframeResetCounter}`}
                        title={`Preview ${activeScreen?.name || "Desain"}`}
                        sandbox="allow-scripts allow-forms"
                        srcDoc={guardedSrcDoc}
                        width={frameWidthPx}
                        height={frameHeightPx}
                        className="w-full h-full border-0 block"
                      />
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
