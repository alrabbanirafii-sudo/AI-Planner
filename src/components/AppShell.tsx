"use client";

import React, {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { AppLink } from "@/components/AppLink";
import {
  BrandBlueprintIcon,
  CloseIcon,
  MenuIcon,
  PanelLeftIcon,
  PlusIcon,
  SlidersIcon,
  TrashIcon,
} from "@/components/Icons";
import type { PlannerProject, PublicSettings, ThemeMode } from "@/types/planner";

export interface ProjectSummary extends PlannerProject {
  prdVersionCount: number;
  designCount?: number;
  totalTasks: number;
  doneTasks: number;
}

interface ShellContextValue {
  projects: ProjectSummary[];
  projectsLoading: boolean;
  projectsError: string | null;
  settings: PublicSettings | null;
  theme: ThemeMode;
  desktopCollapsed: boolean;
  setTheme: (next: ThemeMode) => Promise<void>;
  refreshProjects: () => Promise<void>;
  refreshSettings: () => Promise<void>;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function useAppShell() {
  const ctx = useContext(ShellContext);
  if (!ctx) {
    throw new Error("useAppShell must be used inside AppShell");
  }
  return ctx;
}

const STATUS_LABELS: Record<string, string> = {
  clarifying: "Klarifikasi",
  planned: "PRD Siap",
  in_progress: "Dikerjakan",
  completed: "Selesai",
};

const PROVIDER_BADGE_LABELS: Record<string, string> = {
  antigravity_cli: "Antigravity",
  gemini: "Gemini API",
  ollama: "Ollama",
  openrouter: "OpenRouter",
  groq: "Groq",
  openai: "OpenAI",
  custom: "Custom AI",
};

function formatProviderBadge(s: PublicSettings): string {
  if (s.effectiveMode !== "live") {
    return "Mode Template";
  }
  const providerLabel = PROVIDER_BADGE_LABELS[s.provider] || s.provider;
  const modelLabel =
    s.model === "auto"
      ? "Auto"
      : s.model === "auto-claude"
      ? "Auto Claude"
      : s.model;
  return `${providerLabel} (${modelLabel})`;
}

function PathnameObserver({
  onChange,
}: {
  onChange: (pathname: string) => void;
}) {
  const pathname = usePathname();
  useEffect(() => {
    onChange(pathname);
  }, [pathname, onChange]);
  return null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [pathname, setPathname] = useState("/");
  const router = useRouter();

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [theme, setThemeState] = useState<ThemeMode>("dark");

  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);

  const mobileTriggerRef = useRef<HTMLButtonElement | null>(null);
  const mobileCloseRef = useRef<HTMLButtonElement | null>(null);

  const applyThemeDom = useCallback((next: ThemeMode) => {
    setThemeState(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("ai_planner_theme", next);
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const refreshProjects = useCallback(async () => {
    setProjectsLoading(true);
    setProjectsError(null);
    try {
      const res = await fetch("/api/projects", { cache: "no-store" });
      if (!res.ok) {
        throw new Error("Gagal memuat riwayat proyek.");
      }
      const data = (await res.json()) as { projects: ProjectSummary[] };
      setProjects(data.projects || []);
    } catch (err) {
      setProjectsError(
        err instanceof Error ? err.message : "Gagal memuat proyek."
      );
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { settings: PublicSettings };
      if (data.settings) {
        setSettings(data.settings);
        applyThemeDom(data.settings.theme);
      }
    } catch {
      // Settings fallback handled locally
    }
  }, [applyThemeDom]);

  useEffect(() => {
    let cancelled = false;

    async function loadInitialData() {
      try {
        const [projRes, settingsRes] = await Promise.all([
          fetch("/api/projects", { cache: "no-store" }),
          fetch("/api/settings", { cache: "no-store" }),
        ]);

        if (cancelled) return;

        if (projRes.ok) {
          const data = (await projRes.json()) as { projects: ProjectSummary[] };
          if (!cancelled) {
            setProjects(data.projects || []);
            setProjectsError(null);
          }
        } else if (!cancelled) {
          setProjectsError("Gagal memuat riwayat proyek.");
        }

        if (settingsRes.ok) {
          const data = (await settingsRes.json()) as {
            settings: PublicSettings;
          };
          if (!cancelled && data.settings) {
            setSettings(data.settings);
            applyThemeDom(data.settings.theme);
          }
        }
      } catch {
        if (!cancelled) {
          setProjectsError("Gagal memuat proyek.");
        }
      } finally {
        if (!cancelled) {
          setProjectsLoading(false);
        }
      }
    }

    void loadInitialData();
    return () => {
      cancelled = true;
    };
  }, [applyThemeDom]);

  const setTheme = useCallback(
    async (next: ThemeMode) => {
      applyThemeDom(next);
      try {
        const res = await fetch("/api/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ theme: next }),
        });
        if (res.ok) {
          const data = (await res.json()) as { settings: PublicSettings };
          setSettings(data.settings);
        }
      } catch {
        // Local theme already applied
      }
    },
    [applyThemeDom]
  );

  useEffect(() => {
    if (!mobileOpen) return;
    mobileCloseRef.current?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileOpen(false);
        mobileTriggerRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const handleDeleteProject = async (
    e: React.MouseEvent,
    projectId: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (confirmDeleteId !== projectId) {
      setConfirmDeleteId(projectId);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => {
        setConfirmDeleteId((cur) => (cur === projectId ? null : cur));
      }, 4000);
      return;
    }
    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    setConfirmDeleteId(null);
    setDeletingId(projectId);
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setProjects((prev) => prev.filter((p) => p.id !== projectId));
        if (pathname === `/projects/${projectId}`) {
          router.push("/");
        }
      }
    } finally {
      setDeletingId(null);
    }
  };

  const filteredProjects = projects.filter((p) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.title.toLowerCase().includes(q) ||
      p.idea.toLowerCase().includes(q)
    );
  });

  const closeMobileIfOpen = () => {
    if (mobileOpen) setMobileOpen(false);
  };

  const renderSidebarBody = (isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-[var(--border-subtle)]">
        <AppLink
          href="/"
          onClick={closeMobileIfOpen}
          className="flex items-center gap-2.5 text-[var(--text-primary)] font-semibold tracking-tight min-h-[44px] px-1 rounded-md hover:text-[var(--accent-text)]"
        >
          <BrandBlueprintIcon className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
          <span>AI-Planner</span>
        </AppLink>

        {isMobileDrawer ? (
          <button
            ref={mobileCloseRef}
            type="button"
            onClick={() => {
              setMobileOpen(false);
              mobileTriggerRef.current?.focus();
            }}
            aria-label="Tutup menu navigasi"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setDesktopCollapsed(true)}
            aria-label="Sembunyikan sidebar"
            aria-expanded={!desktopCollapsed}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <PanelLeftIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-3 space-y-2 border-b border-[var(--border-subtle)]">
        <AppLink
          href="/"
          onClick={closeMobileIfOpen}
          className={`flex items-center gap-2.5 w-full min-h-[44px] px-3 rounded-md text-sm font-semibold border transition-colors ${
            pathname === "/"
              ? "bg-[var(--bg-surface-2)] border-[var(--border-strong)] text-[var(--text-primary)]"
              : "bg-[var(--bg-surface-2)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          }`}
        >
          <PlusIcon className="w-4 h-4 shrink-0" />
          <span>Rencana Baru</span>
        </AppLink>

        <nav aria-label="Menu utama" className="grid grid-cols-3 gap-1.5 pt-1">
          <AppLink
            href="/templates"
            onClick={closeMobileIfOpen}
            className={`min-h-[40px] px-2 rounded-md text-xs font-medium flex items-center justify-center border transition-colors ${
              pathname === "/templates" || pathname.startsWith("/templates/")
                ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
            }`}
          >
            Blueprints
          </AppLink>
          <AppLink
            href="/models"
            onClick={closeMobileIfOpen}
            className={`min-h-[40px] px-2 rounded-md text-xs font-medium flex items-center justify-center border transition-colors ${
              pathname === "/models"
                ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
            }`}
          >
            Model
          </AppLink>
          <AppLink
            href="/settings"
            onClick={closeMobileIfOpen}
            className={`min-h-[40px] px-2 rounded-md text-xs font-medium flex items-center justify-center gap-1 border transition-colors ${
              pathname === "/settings"
                ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
            }`}
          >
            <SlidersIcon className="w-3.5 h-3.5 shrink-0" />
            <span>Settings</span>
          </AppLink>
        </nav>
      </div>

      <div className="px-3 pt-3 pb-2">
        <label htmlFor={isMobileDrawer ? "mobile-project-search" : "desktop-project-search"} className="sr-only">
          Cari riwayat proyek
        </label>
        <input
          id={isMobileDrawer ? "mobile-project-search" : "desktop-project-search"}
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari rencana..."
          className="w-full min-h-[40px] px-3 rounded-md text-sm bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4">
        <div className="flex items-center justify-between px-1 py-1.5 text-xs font-medium text-[var(--text-muted)]">
          <span>Riwayat Proyek</span>
          <span>{projects.length}</span>
        </div>

        {projectsLoading ? (
          <div className="space-y-2 py-2" aria-live="polite">
            <div className="h-12 rounded-md bg-[var(--bg-surface-2)] animate-pulse" />
            <div className="h-12 rounded-md bg-[var(--bg-surface-2)] animate-pulse" />
            <p className="text-xs text-[var(--text-muted)] px-1">
              Memuat riwayat proyek...
            </p>
          </div>
        ) : projectsError ? (
          <div className="p-3 rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] text-xs space-y-2">
            <p className="text-[var(--danger)] font-medium">{projectsError}</p>
            <button
              type="button"
              onClick={() => void refreshProjects()}
              className="px-3 min-h-[36px] rounded bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] font-medium"
            >
              Coba Lagi
            </button>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="p-3 rounded-md border border-dashed border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
            {projects.length === 0
              ? "Belum ada rencana tersimpan. Tulis ide aplikasimu di halaman utama untuk memulai."
              : "Tidak ada proyek yang cocok dengan pencarian."}
          </div>
        ) : (
          <ul className="space-y-1">
            {filteredProjects.map((proj) => {
              const isActive = pathname === `/projects/${proj.id}`;
              return (
                <li key={proj.id} className="group relative flex items-center">
                  <AppLink
                    href={`/projects/${proj.id}`}
                    onClick={closeMobileIfOpen}
                    className={`flex-1 min-w-0 text-left px-3 py-2.5 pr-10 rounded-md border transition-colors ${
                      isActive
                        ? "bg-[var(--bg-surface-2)] border-[var(--accent-text)] text-[var(--text-primary)]"
                        : "border-transparent hover:bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <div className="text-sm font-medium truncate">
                      {proj.title}
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-xs text-[var(--text-muted)]">
                      <span>
                        {proj.prdVersionCount === 0 && (proj.designCount || 0) > 0
                          ? "Desain UI"
                          : STATUS_LABELS[proj.status] || proj.status}
                      </span>
                      {(proj.designCount || 0) > 0 && (
                        <span>{proj.designCount} layar</span>
                      )}
                      {proj.totalTasks > 0 && (
                        <span>
                          {proj.doneTasks}/{proj.totalTasks} task
                        </span>
                      )}
                    </div>
                  </AppLink>
                  <button
                    type="button"
                    onClick={(e) => void handleDeleteProject(e, proj.id)}
                    disabled={deletingId === proj.id}
                    aria-label={
                      confirmDeleteId === proj.id
                        ? `Konfirmasi hapus proyek ${proj.title}`
                        : `Hapus proyek ${proj.title}`
                    }
                    className={
                      confirmDeleteId === proj.id
                        ? "absolute right-1.5 min-h-[32px] px-2 flex items-center justify-center rounded text-[11px] font-semibold bg-[var(--danger)] text-white opacity-100 transition-opacity"
                        : "absolute right-1.5 min-w-[34px] min-h-[34px] flex items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity"
                    }
                  >
                    {confirmDeleteId === proj.id ? (
                      "Hapus?"
                    ) : (
                      <TrashIcon className="w-3.5 h-3.5" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <fieldset className="flex items-center justify-between gap-2">
          <legend className="sr-only">Pilih tema tampilan</legend>
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            Tampilan
          </span>
          <div
            role="radiogroup"
            aria-label="Tema aplikasi"
            className="inline-flex rounded-md p-0.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
          >
            <button
              type="button"
              role="radio"
              aria-checked={theme === "light"}
              onClick={() => void setTheme("light")}
              className={`px-3 min-h-[34px] rounded text-xs font-medium transition-colors ${
                theme === "light"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Terang
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={theme === "dark"}
              onClick={() => void setTheme("dark")}
              className={`px-3 min-h-[34px] rounded text-xs font-medium transition-colors ${
                theme === "dark"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Gelap
            </button>
          </div>
        </fieldset>
      </div>
    </div>
  );

  return (
    <ShellContext.Provider
      value={{
        projects,
        projectsLoading,
        projectsError,
        settings,
        theme,
        desktopCollapsed,
        setTheme,
        refreshProjects,
        refreshSettings,
      }}
    >
      <Suspense fallback={null}>
        <PathnameObserver onChange={setPathname} />
      </Suspense>
      <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        {/* Desktop Sidebar */}
        {!desktopCollapsed && (
          <aside
            aria-label="Navigasi samping"
            className="hidden lg:flex lg:flex-col lg:w-72 lg:shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] h-screen sticky top-0"
          >
            {renderSidebarBody(false)}
          </aside>
        )}

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/60"
              onClick={() => {
                setMobileOpen(false);
                mobileTriggerRef.current?.focus();
              }}
              aria-hidden="true"
            />
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Menu navigasi"
              className="relative z-10 w-80 max-w-[85vw] h-full bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] shadow-xl"
            >
              {renderSidebarBody(true)}
            </aside>
          </div>
        )}

        <div className="flex-1 min-w-0 flex flex-col min-h-screen">
          {/* Compact Top Header (borderless on desktop for native desktop feel) */}
          <header className="sticky top-0 lg:static z-30 border-b lg:border-b-0 border-[var(--border-subtle)] bg-[var(--bg-canvas)] lg:bg-transparent px-4 sm:px-6 h-14 lg:h-12 lg:pt-2 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <button
                ref={mobileTriggerRef}
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Buka menu navigasi"
                aria-expanded={mobileOpen}
                className="lg:hidden min-w-[44px] min-h-[44px] -ml-2 px-2 flex items-center gap-1.5 rounded-md text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
              >
                <MenuIcon className="w-5 h-5" />
                <span>Menu</span>
              </button>

              {desktopCollapsed && (
                <button
                  type="button"
                  onClick={() => setDesktopCollapsed(false)}
                  aria-label="Tampilkan sidebar"
                  aria-expanded={!desktopCollapsed}
                  className="hidden lg:flex items-center gap-2 min-h-[40px] px-2.5 rounded-md text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]"
                >
                  <PanelLeftIcon className="w-4 h-4" />
                  <span>Sidebar</span>
                </button>
              )}

              {(desktopCollapsed || pathname !== "/") && (
                <AppLink
                  href="/"
                  className="hidden sm:inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)] truncate"
                >
                  <BrandBlueprintIcon className="w-4 h-4 text-[var(--accent-text)] lg:hidden" />
                  <span className={desktopCollapsed ? "inline" : "lg:hidden"}>
                    AI-Planner
                  </span>
                </AppLink>
              )}
            </div>

            <div className="flex items-center gap-2">
              <AppLink
                href="/settings"
                className="inline-flex items-center gap-2 min-h-[40px] px-3 rounded-md text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
              >
                {!settings ? (
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="w-2 h-2 rounded-full bg-[var(--border-strong)] animate-pulse shrink-0"
                      aria-hidden="true"
                    />
                    <span className="w-20 h-3 rounded bg-[var(--bg-surface-2)] animate-pulse" />
                  </span>
                ) : (
                  <>
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        settings.effectiveMode === "live"
                          ? "bg-[var(--success)]"
                          : "bg-[var(--warning)]"
                      }`}
                      aria-hidden="true"
                    />
                    <span>{formatProviderBadge(settings)}</span>
                  </>
                )}
              </AppLink>
            </div>
          </header>

          <main id="main-content" tabIndex={-1} className="flex-1 min-w-0">
            {children}
          </main>
        </div>
      </div>
    </ShellContext.Provider>
  );
}
