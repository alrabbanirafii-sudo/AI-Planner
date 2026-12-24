"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AppLink } from "@/components/AppLink";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useAppShell } from "@/components/AppShell";
import { ClarifyingCard } from "@/components/ClarifyingCard";
import {
  ContextBundleBar,
  type BundlePipelineSteps,
} from "@/components/ContextBundleBar";
import { DesignCanvasPane } from "@/components/DesignCanvasPane";
import { FlowDiagramPane } from "@/components/FlowDiagramPane";
import { ChevronDownIcon } from "@/components/Icons";
import { PrdDocumentPane } from "@/components/PrdDocumentPane";
import { ProgressBanner } from "@/components/ProgressBanner";
import { ProjectGitPanel } from "@/components/ProjectGitPanel";
import { TaskBenchmarkPane } from "@/components/TaskBenchmarkPane";
import { buildAgentKickoffPrompt } from "@/lib/prompt-export";
import {
  ClientApiError,
  postWithProgress,
  type ClientProgressState,
} from "@/lib/sse-client";
import type {
  ClarifyingAnswer,
  DesignDevice,
  DesignScreen,
  DesignStylePreset,
  PlannerMessage,
  PlannerPrdVersion,
  PlannerProject,
  PlannerTask,
  PrdSection,
  ProjectDesignSpecVersion,
  ProjectFlowVersion,
  PublicSettings,
  TaskStatus,
} from "@/types/planner";

interface ProjectBundleResponse {
  project: PlannerProject;
  messages: PlannerMessage[];
  prdVersions: PlannerPrdVersion[];
  tasks: PlannerTask[];
  designs: DesignScreen[];
  flows?: ProjectFlowVersion[];
  designSpecs?: ProjectDesignSpecVersion[];
  settings: PublicSettings;
}

type WorkspaceTab = "plan" | "flow" | "design" | "tasks";

function ProjectWorkspaceContent({
  projectId,
  initialTab,
}: {
  projectId: string;
  initialTab: WorkspaceTab;
}) {
  const router = useRouter();
  const { refreshProjects } = useAppShell();

  const [bundle, setBundle] = useState<ProjectBundleResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(
    initialTab
  );
  const [mobileSplitView, setMobileSplitView] = useState<"chat" | "prd">(
    "chat"
  );

  const [chatInput, setChatInput] = useState("");
  const [chatMode, setChatMode] = useState<"revise_prd" | "ask_only">(
    "revise_prd"
  );
  const [busyAction, setBusyAction] = useState<
    "clarify" | "chat" | "tasks" | "design" | "flow" | "design_spec" | "bundle" | "rename" | null
  >(null);
  const [bundleSteps, setBundleSteps] = useState<BundlePipelineSteps | null>(
    null
  );
  const [progressState, setProgressState] =
    useState<ClientProgressState | null>(null);
  const [isEnrichingTasks, setIsEnrichingTasks] = useState(false);
  const [enrichProgress, setEnrichProgress] =
    useState<ClientProgressState | null>(null);
  const enrichInFlightRef = useRef(false);
  const bundleRef = useRef<ProjectBundleResponse | null>(null);
  useEffect(() => {
    bundleRef.current = bundle;
  }, [bundle]);
  const [suggestedScreens, setSuggestedScreens] = useState<string[]>([]);
  const [selectedDesignVersions, setSelectedDesignVersions] = useState<
    Record<string, number>
  >({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [needsSimulationFallback, setNeedsSimulationFallback] = useState<
    null | (() => void)
  >(null);

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);

  useEffect(() => {
    if (!headerMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        headerMenuRef.current &&
        !headerMenuRef.current.contains(e.target as Node)
      ) {
        setHeaderMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setHeaderMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [headerMenuOpen]);
  const [gitPanelOpen, setGitPanelOpen] = useState(false);
  const [tplTitleDraft, setTplTitleDraft] = useState("");
  const [tplSummaryDraft, setTplSummaryDraft] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [savedTemplateSlug, setSavedTemplateSlug] = useState<string | null>(
    null
  );

  const fetchBundle = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Proyek tidak ditemukan.");
      }
      const data = (await res.json()) as ProjectBundleResponse;
      setBundle(data);
      setTitleDraft(data.project.title);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Gagal memuat proyek."
      );
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  const runBackgroundTaskEnrichment = useCallback(async () => {
    if (enrichInFlightRef.current) return;
    enrichInFlightRef.current = true;
    setIsEnrichingTasks(true);
    setEnrichProgress({
      step: 0,
      total: 4,
      label: "Memperkaya prompt detail Antigravity per fase secara paralel...",
    });

    try {
      const enriched = await postWithProgress<ProjectBundleResponse>(
        `/api/projects/${projectId}/tasks/enrich`,
        {},
        (state) => setEnrichProgress(state)
      );
      setBundle((prev) => {
        if (!prev) return enriched;
        const enrichedById = new Map(enriched.tasks.map((t) => [t.id, t]));
        return {
          ...prev,
          tasks: prev.tasks.map((task) => {
            const fresh = enrichedById.get(task.id);
            if (!fresh) return task;
            return {
              ...task,
              antigravityPrompt: fresh.antigravityPrompt,
              recommendation: fresh.recommendation,
              updatedAt: fresh.updatedAt,
            };
          }),
        };
      });
    } catch {
      // Baseline prompt is already saved; manual Pertajam Prompt remains available per task
    } finally {
      enrichInFlightRef.current = false;
      setIsEnrichingTasks(false);
      setEnrichProgress(null);
    }
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;

    async function loadInitialBundle() {
      try {
        const res = await fetch(`/api/projects/${projectId}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || "Proyek tidak ditemukan.");
        }
        const data = (await res.json()) as ProjectBundleResponse;
        if (!cancelled) {
          setBundle(data);
          setTitleDraft(data.project.title);
          setLoadError(null);
          if (
            data.settings?.effectiveMode === "live" &&
            data.tasks.some((t) => t.recommendation.promptEnriched === false)
          ) {
            void runBackgroundTaskEnrichment();
          }
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Gagal memuat proyek."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadInitialBundle();
    return () => {
      cancelled = true;
    };
  }, [projectId, runBackgroundTaskEnrichment]);

  const handleClarifySubmit = async (
    answers: ClarifyingAnswer[],
    extraInstruction: string,
    useSimulation = false
  ) => {
    setBusyAction("clarify");
    setProgressState({
      step: 1,
      total: 4,
      label: "Menyusun Produk & Arsitektur PRD secara paralel...",
    });
    setActionError(null);
    setNeedsSimulationFallback(null);

    try {
      const data = await postWithProgress<ProjectBundleResponse>(
        `/api/projects/${projectId}/clarify`,
        {
          answers,
          extraInstruction,
          useSimulation,
        },
        (state) => setProgressState(state)
      );
      setBundle(data);
      setMobileSplitView("prd");
      await refreshProjects();
    } catch (err) {
      if (err instanceof ClientApiError) {
        if (err.code === "API_KEY_REQUIRED") {
          setNeedsSimulationFallback(
            () => () => void handleClarifySubmit(answers, extraInstruction, true)
          );
        }
        setActionError(err.userMessage || err.code || "Gagal menyusun PRD.");
        return;
      }
      setActionError("Koneksi gagal saat menyusun PRD.");
    } finally {
      setBusyAction(null);
      setProgressState(null);
    }
  };

  const handleSendChat = async (useSimulation = false) => {
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    setBusyAction("chat");
    setProgressState({
      step: 1,
      total: chatMode === "ask_only" ? 1 : 3,
      label:
        chatMode === "ask_only"
          ? "Menjawab pertanyaan terkait PRD..."
          : "Menganalisis bagian PRD yang terdampak revisi...",
    });
    setActionError(null);
    setNeedsSimulationFallback(null);

    try {
      const data = await postWithProgress<ProjectBundleResponse>(
        `/api/projects/${projectId}/chat`,
        {
          message: trimmed,
          mode: chatMode,
          useSimulation,
        },
        (state) => setProgressState(state)
      );
      setBundle(data);
      setChatInput("");
      if (chatMode === "revise_prd") {
        setMobileSplitView("prd");
      }
      await refreshProjects();
    } catch (err) {
      if (err instanceof ClientApiError) {
        if (err.code === "API_KEY_REQUIRED") {
          setNeedsSimulationFallback(() => () => void handleSendChat(true));
        }
        setActionError(err.userMessage || err.code || "Gagal mengirim pesan.");
        return;
      }
      setActionError("Koneksi gagal saat mengirim pesan.");
    } finally {
      setBusyAction(null);
      setProgressState(null);
    }
  };

  const handleGenerateTasks = async (useSimulation = false) => {
    setBusyAction("tasks");
    setProgressState({
      step: 1,
      total: 3,
      label: "Menyusun struktur fase & prioritas Task Benchmark...",
    });
    setActionError(null);
    setNeedsSimulationFallback(null);

    try {
      const data = await postWithProgress<
        ProjectBundleResponse & { hasPendingEnrichment?: boolean }
      >(
        `/api/projects/${projectId}/tasks/generate`,
        { useSimulation },
        (state) => setProgressState(state)
      );
      setBundle(data);
      setBundleSteps((prev) => (prev ? { ...prev, tasks: "done" } : prev));
      setActiveTab("tasks");
      await refreshProjects();
      if (data.hasPendingEnrichment) {
        void runBackgroundTaskEnrichment();
      }
    } catch (err) {
      if (err instanceof ClientApiError) {
        if (err.code === "API_KEY_REQUIRED") {
          setNeedsSimulationFallback(
            () => () => void handleGenerateTasks(true)
          );
        }
        setActionError(
          err.userMessage || err.code || "Gagal memecah PRD menjadi task."
        );
        return;
      }
      setActionError("Koneksi gagal saat generate task benchmark.");
    } finally {
      setBusyAction(null);
      setProgressState(null);
    }
  };

  const handleEnrichSingleTask = async (taskId: string) => {
    setActionError(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}/prompt`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as {
        task?: PlannerTask | null;
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setActionError(
          data.message || data.error || "Gagal mempertajam prompt task."
        );
        return;
      }
      if (data.task && bundle) {
        setBundle((prev) =>
          prev
            ? {
                ...prev,
                tasks: prev.tasks.map((t) =>
                  t.id === taskId ? data.task! : t
                ),
              }
            : prev
        );
      }
    } catch {
      setActionError("Koneksi gagal saat mempertajam prompt task.");
    }
  };

  const handleSaveManualPrd = async (payload: {
    title: string;
    sections: PrdSection[];
    saveAsNewVersion: boolean;
  }) => {
    setActionError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/prd`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || "Gagal menyimpan perubahan PRD.");
        return;
      }
      setBundle(data as ProjectBundleResponse);
      await refreshProjects();
    } catch {
      setActionError("Koneksi gagal saat menyimpan perubahan PRD.");
    }
  };

  const handleUpdateTask = async (
    taskId: string,
    patch: { status?: TaskStatus; notes?: string; antigravityPrompt?: string }
  ) => {
    setActionError(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json().catch(() => ({}))) as {
        task?: PlannerTask | null;
        error?: string;
      };
      if (!res.ok) {
        setActionError(data.error || "Gagal memperbarui status task.");
        return;
      }
      if (data.task) {
        setBundle((prev) => {
          if (!prev) return prev;
          const nextTasks = prev.tasks.map((t) =>
            t.id === taskId ? data.task! : t
          );
          const allDone = nextTasks.length > 0 && nextTasks.every((t) => t.status === "done");
          const anyStarted = nextTasks.some(
            (t) =>
              t.status === "done" ||
              t.status === "in_progress" ||
              t.status === "failed"
          );
          const nextStatus = allDone
            ? "completed"
            : anyStarted
            ? "in_progress"
            : "planned";
          return {
            ...prev,
            tasks: nextTasks,
            project: { ...prev.project, status: nextStatus },
          };
        });
        await refreshProjects();
      }
    } catch {
      setActionError("Koneksi gagal saat memperbarui task.");
    }
  };

  const handleRenameProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleDraft.trim()) return;
    setBusyAction("rename");
    setActionError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: titleDraft.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as ProjectBundleResponse & {
        error?: string;
      };
      if (!res.ok) {
        setActionError(data.error || "Gagal mengubah nama proyek.");
        return;
      }
      setBundle(data);
      setEditingTitle(false);
      await refreshProjects();
    } catch {
      setActionError("Koneksi gagal saat mengubah nama proyek.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent,
    tab: WorkspaceTab
  ) => {
    const order: WorkspaceTab[] = ["plan", "flow", "design", "tasks"];
    const idx = order.indexOf(tab);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setActiveTab(order[(idx + 1) % order.length]);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveTab(order[(idx - 1 + order.length) % order.length]);
    }
  };

  const handleGenerateFlow = async (
    customInstruction?: string,
    useSimulation = false
  ) => {
    setBusyAction("flow");
    setProgressState({
      step: 1,
      total: 2,
      label: "Memetakan User Flow & Database ERD (Mermaid)...",
    });
    setActionError(null);
    setNeedsSimulationFallback(null);

    try {
      const data = await postWithProgress<ProjectBundleResponse>(
        `/api/projects/${projectId}/flows/generate`,
        { customInstruction, useSimulation },
        (state) => setProgressState(state)
      );
      setBundle(data);
      setBundleSteps((prev) => (prev ? { ...prev, flow: "done" } : prev));
      await refreshProjects();
    } catch (err) {
      if (err instanceof ClientApiError) {
        if (err.code === "API_KEY_REQUIRED" || err.status === 429 || err.status === 503) {
          setNeedsSimulationFallback(() => () => {
            void handleGenerateFlow(customInstruction, true);
          });
        }
        setActionError(
          err.userMessage || err.code || "Gagal menyusun App Flow & ERD."
        );
        return;
      }
      setActionError("Koneksi gagal saat menyusun App Flow.");
    } finally {
      setBusyAction(null);
      setProgressState(null);
    }
  };

  const handleGenerateDesignSpec = async (
    params: { stylePreset: DesignStylePreset; customInstruction?: string },
    useSimulation = false
  ) => {
    setBusyAction("design_spec");
    setProgressState({
      step: 1,
      total: 2,
      label: "Menyusun UX & UI Brief (DESIGN.md)...",
    });
    setActionError(null);
    setNeedsSimulationFallback(null);

    try {
      const data = await postWithProgress<ProjectBundleResponse>(
        `/api/projects/${projectId}/design-specs/generate`,
        { ...params, useSimulation },
        (state) => setProgressState(state)
      );
      setBundle(data);
      setBundleSteps((prev) => (prev ? { ...prev, designSpec: "done" } : prev));
      await refreshProjects();
    } catch (err) {
      if (err instanceof ClientApiError) {
        if (err.code === "API_KEY_REQUIRED" || err.status === 429 || err.status === 503) {
          setNeedsSimulationFallback(() => () => {
            void handleGenerateDesignSpec(params, true);
          });
        }
        setActionError(
          err.userMessage || err.code || "Gagal menyusun DESIGN.md."
        );
        return;
      }
      setActionError("Koneksi gagal saat menyusun DESIGN.md.");
    } finally {
      setBusyAction(null);
      setProgressState(null);
    }
  };

  const handleImportDesignSpec = async (params: {
    markdown: string;
    summary?: string;
    stylePreset?: DesignStylePreset;
  }): Promise<boolean> => {
    setBusyAction("design_spec");
    setActionError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/design-specs/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const data = (await res.json().catch(() => ({}))) as ProjectBundleResponse & {
        error?: string;
      };
      if (!res.ok) {
        setActionError(data.error || "Gagal mengimpor DESIGN.md.");
        return false;
      }
      setBundle(data);
      setBundleSteps((prev) => (prev ? { ...prev, designSpec: "done" } : prev));
      await refreshProjects();
      return true;
    } catch {
      setActionError("Koneksi gagal saat mengimpor DESIGN.md.");
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportExternalHtml = async (params: {
    screenId?: string;
    screenName?: string;
    device: DesignDevice;
    stylePreset: DesignStylePreset;
    html: string;
  }): Promise<string | null> => {
    setBusyAction("design");
    setActionError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/designs/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const data = (await res.json()) as ProjectBundleResponse & {
        importedScreenId?: string;
        error?: string;
      };
      if (!res.ok) {
        setActionError(data.error || "Gagal mengimpor HTML eksternal.");
        return null;
      }
      setBundle(data);
      await refreshProjects();
      return data.importedScreenId || null;
    } catch {
      setActionError("Koneksi gagal saat menyimpan HTML eksternal.");
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateScreen = async (
    params: {
      screenName: string;
      customInstruction?: string;
      device: DesignDevice;
      stylePreset: DesignStylePreset;
    },
    useSimulation = false
  ): Promise<string | null> => {
    setBusyAction("design");
    setProgressState({
      step: 1,
      total: 2,
      label: `Merancang UI "${params.screenName}"...`,
    });
    setActionError(null);
    setNeedsSimulationFallback(null);

    try {
      const data = await postWithProgress<
        ProjectBundleResponse & {
          createdScreenId?: string;
          suggestedNextScreens?: string[];
        }
      >(
        `/api/projects/${projectId}/designs/generate`,
        { ...params, useSimulation },
        (state) => setProgressState(state)
      );
      setBundle(data);
      if (Array.isArray(data.suggestedNextScreens)) {
        setSuggestedScreens(data.suggestedNextScreens);
      }
      await refreshProjects();
      return data.createdScreenId || null;
    } catch (err) {
      if (err instanceof ClientApiError) {
        if (err.code === "API_KEY_REQUIRED") {
          setNeedsSimulationFallback(
            () => () => void handleGenerateScreen(params, true)
          );
        }
        setActionError(err.userMessage || err.code || "Gagal membuat desain.");
        return null;
      }
      setActionError("Koneksi gagal saat membuat desain.");
      return null;
    } finally {
      setBusyAction(null);
      setProgressState(null);
    }
  };

  const handleReviseScreen = async (
    params: {
      screenId: string;
      instruction: string;
      device: DesignDevice;
      stylePreset: DesignStylePreset;
    },
    useSimulation = false
  ) => {
    setBusyAction("design");
    setProgressState({
      step: 1,
      total: 2,
      label: "Memperbarui kode HTML desain...",
    });
    setActionError(null);
    setNeedsSimulationFallback(null);

    try {
      const data = await postWithProgress<
        ProjectBundleResponse & {
          updatedVersionNumber?: number;
          suggestedNextScreens?: string[];
        }
      >(
        `/api/designs/${params.screenId}/revise`,
        {
          instruction: params.instruction,
          device: params.device,
          stylePreset: params.stylePreset,
          useSimulation,
        },
        (state) => setProgressState(state)
      );
      setBundle(data);
      if (typeof data.updatedVersionNumber === "number") {
        setSelectedDesignVersions((prev) => ({
          ...prev,
          [params.screenId]: data.updatedVersionNumber as number,
        }));
      }
      if (Array.isArray(data.suggestedNextScreens)) {
        setSuggestedScreens(data.suggestedNextScreens);
      }
      await refreshProjects();
    } catch (err) {
      if (err instanceof ClientApiError) {
        if (err.code === "API_KEY_REQUIRED") {
          setNeedsSimulationFallback(
            () => () => void handleReviseScreen(params, true)
          );
        }
        setActionError(
          err.userMessage || err.code || "Gagal merevisi desain."
        );
        return;
      }
      setActionError("Koneksi gagal saat merevisi desain.");
    } finally {
      setBusyAction(null);
      setProgressState(null);
    }
  };

  const handleDeleteScreen = async (screenId: string) => {
    setBusyAction("design");
    setActionError(null);
    try {
      const res = await fetch(`/api/designs/${screenId}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as ProjectBundleResponse & {
        error?: string;
      };
      if (!res.ok) {
        setActionError(data.error || "Gagal menghapus layar desain.");
        return;
      }
      setBundle(data);
      await refreshProjects();
    } catch {
      setActionError("Koneksi gagal saat menghapus layar desain.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateAllContext = async (useSimulation = false) => {
    const latestBundle = bundleRef.current ?? bundle;
    if (!latestBundle || latestBundle.prdVersions.length === 0 || busyAction !== null) {
      return;
    }

    const curPrdVer = latestBundle.prdVersions[0]?.versionNumber || 0;
    const curFlows = latestBundle.flows || [];
    const curSpecs = latestBundle.designSpecs || [];
    const curFlowOutdated =
      curFlows.length > 0 &&
      curPrdVer > 0 &&
      curFlows[0].prdVersionNumber < curPrdVer;
    const curSpecOutdated =
      curSpecs.length > 0 &&
      curPrdVer > 0 &&
      curSpecs[0].prdVersionNumber < curPrdVer;

    const needFlow = curFlows.length === 0 || curFlowOutdated;
    const needDesignSpec = curSpecs.length === 0 || curSpecOutdated;
    const needTasks = latestBundle.tasks.length === 0;

    if (!needFlow && !needDesignSpec && !needTasks) {
      setGitPanelOpen(true);
      return;
    }

    setBusyAction("bundle");
    setActionError(null);
    setNeedsSimulationFallback(null);
    setBundleSteps({
      flow: needFlow ? "running" : "skipped",
      designSpec: needDesignSpec ? "running" : "skipped",
      tasks: needTasks ? "pending" : "skipped",
    });

    const failures: string[] = [];
    let firstErrorMsg = "";
    let canFallbackSim = false;
    let hasFatalAuthError = false;

    const recordErr = (label: string, err: unknown) => {
      failures.push(label);
      if (err instanceof ClientApiError) {
        if (err.code === "API_KEY_REQUIRED" || err.status === 401) {
          hasFatalAuthError = true;
          canFallbackSim = true;
        } else if (err.status === 429 || err.status === 503) {
          canFallbackSim = true;
        }
        if (!firstErrorMsg) {
          firstErrorMsg = err.userMessage || err.code || `Gagal menyusun ${label}.`;
        }
      } else if (!firstErrorMsg) {
        firstErrorMsg = `Koneksi gagal saat menyusun ${label}.`;
      }
    };

    try {
      const parallelJobs: Promise<void>[] = [];

      if (needFlow) {
        parallelJobs.push(
          postWithProgress<ProjectBundleResponse>(
            `/api/projects/${projectId}/flows/generate`,
            {
              customInstruction: curFlowOutdated
                ? `Sinkronkan App Flow & ERD dengan perubahan terbaru di PRD v${curPrdVer}`
                : undefined,
              useSimulation,
            }
          )
            .then((data) => {
              setBundle((prev) => {
                const next = prev
                  ? {
                      ...prev,
                      flows: data.flows ?? prev.flows,
                      project: data.project,
                    }
                  : data;
                bundleRef.current = next;
                return next;
              });
              setBundleSteps((prev) =>
                prev ? { ...prev, flow: "done" } : prev
              );
            })
            .catch((err) => {
              recordErr("App Flow", err);
              setBundleSteps((prev) =>
                prev ? { ...prev, flow: "error" } : prev
              );
            })
        );
      }

      if (needDesignSpec) {
        parallelJobs.push(
          postWithProgress<ProjectBundleResponse>(
            `/api/projects/${projectId}/design-specs/generate`,
            {
              stylePreset: "auto",
              customInstruction: curSpecOutdated
                ? `Sinkronkan UX Brief (DESIGN.md) dengan perubahan terbaru di PRD v${curPrdVer}`
                : undefined,
              useSimulation,
            }
          )
            .then((data) => {
              setBundle((prev) => {
                const next = prev
                  ? {
                      ...prev,
                      designSpecs: data.designSpecs ?? prev.designSpecs,
                      project: data.project,
                    }
                  : data;
                bundleRef.current = next;
                return next;
              });
              setBundleSteps((prev) =>
                prev ? { ...prev, designSpec: "done" } : prev
              );
            })
            .catch((err) => {
              recordErr("UX Brief", err);
              setBundleSteps((prev) =>
                prev ? { ...prev, designSpec: "error" } : prev
              );
            })
        );
      }

      if (parallelJobs.length > 0) {
        await Promise.allSettled(parallelJobs);
      }

      if (needTasks) {
        if (hasFatalAuthError) {
          failures.push("Task Benchmark");
          setBundleSteps((prev) => (prev ? { ...prev, tasks: "error" } : prev));
        } else {
          setBundleSteps((prev) => (prev ? { ...prev, tasks: "running" } : prev));
          try {
            const data = await postWithProgress<
              ProjectBundleResponse & { hasPendingEnrichment?: boolean }
            >(`/api/projects/${projectId}/tasks/generate`, { useSimulation });
            bundleRef.current = data;
            setBundle(data);
            setBundleSteps((prev) => (prev ? { ...prev, tasks: "done" } : prev));
            if (data.hasPendingEnrichment) {
              void runBackgroundTaskEnrichment();
            }
          } catch (err) {
            recordErr("Task Benchmark", err);
            setBundleSteps((prev) => (prev ? { ...prev, tasks: "error" } : prev));
          }
        }
      }

      await refreshProjects();

      if (failures.length > 0) {
        setActionError(
          `Sebagian paket gagal disiapkan (${failures.join(", ")}): ${firstErrorMsg}. Klik lagi untuk melanjutkan bagian yang belum selesai.`
        );
        if (canFallbackSim) {
          setNeedsSimulationFallback(
            () => () => void handleGenerateAllContext(true)
          );
        }
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveAsTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTemplate(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/save-template`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: tplTitleDraft.trim() || undefined,
          summary: tplSummaryDraft.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        template?: { slug: string };
        error?: string;
      };
      if (!res.ok || !data.template) {
        setActionError(data.error || "Gagal menyimpan template.");
        return;
      }
      setSavedTemplateSlug(data.template.slug);
      setSaveTemplateOpen(false);
    } catch {
      setActionError("Koneksi gagal saat menyimpan template.");
    } finally {
      setSavingTemplate(false);
    }
  };

  useEffect(() => {
    if (!saveTemplateOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setSaveTemplateOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saveTemplateOpen]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-4">
        <div className="h-12 w-72 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 h-[480px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
          <div className="lg:col-span-7 h-[480px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          Memuat workspace proyek...
        </p>
      </div>
    );
  }

  if (loadError || !bundle) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-[var(--text-primary)]">
          Proyek tidak dapat dibuka
        </h1>
        <p className="text-sm text-[var(--danger)]">
          {loadError || "Data proyek tidak tersedia."}
        </p>
        <div className="flex justify-center gap-3">
          <button
            type="button"
            onClick={() => void fetchBundle()}
            className="min-h-[44px] px-4 rounded-md text-sm font-semibold border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
          >
            Muat Ulang
          </button>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="min-h-[44px] px-4 rounded-md text-sm font-semibold bg-[var(--accent)] text-[var(--accent-fg)]"
          >
            Kembali ke Beranda
          </button>
        </div>
      </div>
    );
  }

  const {
    project,
    messages,
    prdVersions,
    tasks,
    designs = [],
    flows = [],
    designSpecs = [],
    settings,
  } = bundle;
  const preferredAgent = settings.preferredAgent || "Antigravity";
  const hasPrd = prdVersions.length > 0;
  const latestPrdVersion = prdVersions[0]?.versionNumber || 0;
  const flowOutdated =
    flows.length > 0 &&
    latestPrdVersion > 0 &&
    flows[0].prdVersionNumber < latestPrdVersion;
  const designSpecOutdated =
    designSpecs.length > 0 &&
    latestPrdVersion > 0 &&
    designSpecs[0].prdVersionNumber < latestPrdVersion;
  const doneCount = tasks.filter((t) => t.status === "done").length;
  const kickoffPrompt = buildAgentKickoffPrompt(
    project,
    prdVersions[0],
    tasks,
    preferredAgent,
    {
      latestFlow: flows[0],
      latestDesignSpec: designSpecs[0],
      designs,
    }
  );
  const designVersionsQuery = Object.entries(selectedDesignVersions)
    .map(([sId, vNum]) => `${sId}:${vNum}`)
    .join(",");

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Workspace Header & Tab Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
        <div className="space-y-1 min-w-0">
          {editingTitle ? (
            <form
              onSubmit={(e) => void handleRenameProject(e)}
              className="flex flex-wrap items-center gap-2"
            >
              <label htmlFor="rename-project-input" className="sr-only">
                Ubah nama proyek
              </label>
              <input
                id="rename-project-input"
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                className="min-h-[40px] px-3 rounded-md text-base font-bold bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)]"
              />
              <button
                type="submit"
                disabled={busyAction === "rename"}
                className="min-h-[40px] px-3 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)]"
              >
                Simpan
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingTitle(false);
                  setTitleDraft(project.title);
                }}
                className="min-h-[40px] px-3 rounded-md text-xs text-[var(--text-secondary)] border border-[var(--border-subtle)]"
              >
                Batal
              </button>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] truncate">
                {project.title}
              </h1>
              <div ref={headerMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setHeaderMenuOpen((v) => !v)}
                  aria-expanded={headerMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Opsi proyek"
                  className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-[32px] px-2.5 rounded text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] whitespace-nowrap"
                >
                  <span>Opsi</span>
                  <ChevronDownIcon className="w-3.5 h-3.5" />
                </button>

                {headerMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Menu opsi proyek"
                    className="absolute left-0 mt-1.5 w-52 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl p-1.5 z-30"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setEditingTitle(true);
                      }}
                      className="w-full text-left flex items-center px-3 min-h-[40px] rounded-md text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                    >
                      Ubah nama proyek
                    </button>
                    {(hasPrd || tasks.length > 0) && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          setTplTitleDraft(project.title);
                          setTplSummaryDraft(project.idea.slice(0, 140));
                          setSavedTemplateSlug(null);
                          setSaveTemplateOpen((v) => !v);
                        }}
                        className="w-full text-left flex items-center px-3 min-h-[40px] rounded-md text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                      >
                        Simpan sebagai Blueprint
                      </button>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setGitPanelOpen((v) => !v)}
                className={`min-h-[40px] sm:min-h-[32px] px-3 sm:px-2.5 rounded text-xs font-medium border transition-colors whitespace-nowrap ${
                  gitPanelOpen
                    ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                }`}
              >
                GitHub Kickoff
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
            {project.techStackSummary && (
              <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                {project.techStackSummary}
              </span>
            )}
            {project.recommendedTarget && (
              <span>Target: {project.recommendedTarget}</span>
            )}
            {project.githubRepo && (
              <a
                href={`https://github.com/${project.githubRepo}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-[var(--accent-text)] hover:underline"
              >
                {project.githubRepo}
              </a>
            )}
            {tasks.length > 0 && (
              <span className="text-[var(--accent-text)] font-medium">
                {doneCount}/{tasks.length} task selesai
              </span>
            )}
          </div>
        </div>

        {/* Main Workspace Tabs */}
        <div
          role="tablist"
          aria-label="Tampilan workspace proyek"
          className="inline-flex flex-wrap sm:flex-nowrap shrink-0 p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] self-start"
        >
          <button
            type="button"
            role="tab"
            id="tab-plan"
            aria-selected={activeTab === "plan"}
            aria-controls="panel-plan"
            tabIndex={activeTab === "plan" ? 0 : -1}
            onClick={() => setActiveTab("plan")}
            onKeyDown={(e) => handleTabKeyDown(e, "plan")}
            className={`min-h-[40px] px-3.5 rounded-md text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
              activeTab === "plan"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Perencanaan & PRD
          </button>
          <button
            type="button"
            role="tab"
            id="tab-flow"
            aria-selected={activeTab === "flow"}
            aria-controls="panel-flow"
            tabIndex={activeTab === "flow" ? 0 : -1}
            onClick={() => setActiveTab("flow")}
            onKeyDown={(e) => handleTabKeyDown(e, "flow")}
            className={`min-h-[40px] px-3.5 rounded-md text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
              activeTab === "flow"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <span>App Flow ({flows.length})</span>
            {flowOutdated && (
              <span
                title="Perlu sinkronisasi dengan PRD terbaru"
                className="w-2 h-2 rounded-full bg-[var(--warning)]"
              />
            )}
          </button>
          <button
            type="button"
            role="tab"
            id="tab-design"
            aria-selected={activeTab === "design"}
            aria-controls="panel-design"
            tabIndex={activeTab === "design" ? 0 : -1}
            onClick={() => setActiveTab("design")}
            onKeyDown={(e) => handleTabKeyDown(e, "design")}
            className={`min-h-[40px] px-3.5 rounded-md text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
              activeTab === "design"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <span>Desain ({designs.length + designSpecs.length})</span>
            {designSpecOutdated && (
              <span
                title="DESIGN.md perlu sinkronisasi dengan PRD terbaru"
                className="w-2 h-2 rounded-full bg-[var(--warning)]"
              />
            )}
          </button>
          <button
            type="button"
            role="tab"
            id="tab-tasks"
            aria-selected={activeTab === "tasks"}
            aria-controls="panel-tasks"
            tabIndex={activeTab === "tasks" ? 0 : -1}
            onClick={() => setActiveTab("tasks")}
            onKeyDown={(e) => handleTabKeyDown(e, "tasks")}
            className={`min-h-[40px] px-3.5 rounded-md text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
              activeTab === "tasks"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Task Benchmark ({tasks.length})
          </button>
        </div>
      </div>

      {/* Git & GitHub Inline Panel */}
      {gitPanelOpen && (
        <ProjectGitPanel
          project={project}
          hasGithubToken={settings.hasGithubToken}
          kickoffPrompt={kickoffPrompt}
          onProjectUpdated={(nextProject) =>
            setBundle((prev) =>
              prev ? { ...prev, project: nextProject } : prev
            )
          }
          onClose={() => setGitPanelOpen(false)}
        />
      )}

      {/* Save as Custom Template Inline Panel */}
      {saveTemplateOpen && (
        <form
          onSubmit={(e) => void handleSaveAsTemplate(e)}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Simpan Proyek ke Template Saya
            </h2>
            <button
              type="button"
              onClick={() => setSaveTemplateOpen(false)}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] min-h-[32px] px-2"
            >
              Tutup
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="save-tpl-title"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Nama Template
              </label>
              <input
                id="save-tpl-title"
                type="text"
                value={tplTitleDraft}
                onChange={(e) => setTplTitleDraft(e.target.value)}
                required
                className="w-full min-h-[38px] px-3 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label
                htmlFor="save-tpl-summary"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Ringkasan Singkat
              </label>
              <input
                id="save-tpl-summary"
                type="text"
                value={tplSummaryDraft}
                onChange={(e) => setTplSummaryDraft(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-md text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={savingTemplate}
              className="min-h-[38px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {savingTemplate ? "Menyimpan..." : "Simpan ke Template Saya"}
            </button>
          </div>
        </form>
      )}

      {savedTemplateSlug && (
        <div
          role="status"
          className="rounded-lg border border-[var(--success)]/40 bg-[var(--success-soft)] px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
        >
          <span className="text-[var(--success)] font-medium">
            Proyek berhasil disimpan ke Template Saya.
          </span>
          <AppLink
            href={`/templates/${savedTemplateSlug}`}
            className="font-semibold text-[var(--text-primary)] underline"
          >
            Lihat Template
          </AppLink>
        </div>
      )}

      {/* One-Click Context Bundle Bar */}
      {hasPrd && (
        <ContextBundleBar
          projectId={project.id}
          latestPrdVersion={latestPrdVersion}
          designVersionsQuery={designVersionsQuery}
          flowReady={flows.length > 0}
          flowOutdated={flowOutdated}
          designSpecReady={designSpecs.length > 0}
          designSpecOutdated={designSpecOutdated}
          tasksReady={tasks.length > 0}
          tasksCount={tasks.length}
          hasGithubRepo={Boolean(project.githubRepo)}
          isRunning={busyAction === "bundle"}
          isAnyBusy={busyAction !== null}
          isEnrichingTasks={isEnrichingTasks}
          steps={bundleSteps}
          onRunAll={() => void handleGenerateAllContext(false)}
          onOpenGitHubKickoff={() => setGitPanelOpen(true)}
          onSelectTab={(tab) => setActiveTab(tab)}
        />
      )}

      {/* Action Error Alert */}
      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] p-3.5 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <span className="text-[var(--danger)] font-medium">{actionError}</span>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {needsSimulationFallback && (
              <>
                <AppLink
                  href="/settings"
                  className="inline-flex items-center min-h-[38px] px-3 rounded-md text-xs font-semibold bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]"
                >
                  Atur API Key
                </AppLink>
                <button
                  type="button"
                  onClick={needsSimulationFallback}
                  className="min-h-[38px] px-3 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)]"
                >
                  Gunakan Mode Template
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setNeedsSimulationFallback(null);
              }}
              className="min-h-[38px] px-2.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Tab Panel 1: Split-Pane Chat & PRD */}
      <div
        role="tabpanel"
        id="panel-plan"
        aria-labelledby="tab-plan"
        hidden={activeTab !== "plan"}
      >
        {/* Mobile/Tablet Split-Pane Switcher */}
        <div className="lg:hidden flex items-center gap-2 mb-3">
          <button
            type="button"
            onClick={() => setMobileSplitView("chat")}
            aria-pressed={mobileSplitView === "chat"}
            className={`flex-1 min-h-[42px] rounded-md text-xs font-semibold border ${
              mobileSplitView === "chat"
                ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
            }`}
          >
            Percakapan & Q&A
          </button>
          <button
            type="button"
            onClick={() => setMobileSplitView("prd")}
            aria-pressed={mobileSplitView === "prd"}
            className={`flex-1 min-h-[42px] rounded-md text-xs font-semibold border ${
              mobileSplitView === "prd"
                ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
            }`}
          >
            Dokumen PRD {hasPrd ? `(v${prdVersions[0].versionNumber})` : ""}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Pane: Conversation & Clarifying Q&A */}
          <section
            aria-label="Percakapan perencanaan"
            className={`lg:col-span-5 flex flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:sticky lg:top-18 lg:max-h-[calc(100vh-6rem)] ${
              mobileSplitView === "chat" ? "flex" : "hidden lg:flex"
            }`}
          >
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Percakapan Brainstorming
              </h2>
              <span className="text-xs text-[var(--text-muted)]">
                {messages.length} pesan
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 max-h-[560px] lg:max-h-none">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <div
                    key={msg.id}
                    className={`space-y-1.5 ${
                      isUser ? "pl-6" : "pr-2"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-[11px] font-medium text-[var(--text-muted)]">
                      <span>{isUser ? "Kamu" : "AI-Planner"}</span>
                      {msg.metadata.simulated && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[10px]">
                          Mode Template
                        </span>
                      )}
                      {msg.metadata.versionNumber && (
                        <span className="text-[var(--accent-text)] font-semibold">
                          PRD v{msg.metadata.versionNumber}
                        </span>
                      )}
                    </div>

                    <div
                      className={`rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                        isUser
                          ? "bg-[var(--bg-surface-2)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                          : "bg-[var(--bg-canvas)] text-[var(--text-secondary)] border border-[var(--border-subtle)]"
                      }`}
                    >
                      <div className="prd-prose chat-prose min-w-0">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {msg.content}
                        </ReactMarkdown>
                      </div>

                      {msg.kind === "clarifying_questions" &&
                        msg.metadata.questions &&
                        msg.metadata.questions.length > 0 && (
                          <ClarifyingCard
                            questions={msg.metadata.questions}
                            disabled={busyAction !== null}
                            hasPrdAlready={hasPrd}
                            onSubmit={(answers, extra) =>
                              void handleClarifySubmit(answers, extra)
                            }
                          />
                        )}
                    </div>
                  </div>
                );
              })}

              {busyAction === "clarify" || busyAction === "chat" ? (
                <ProgressBanner
                  progress={progressState}
                  fallbackLabel={
                    busyAction === "clarify"
                      ? "Menyusun PRD 7 bagian secara paralel..."
                      : "Memproses pembaruan PRD..."
                  }
                  compact
                />
              ) : null}
            </div>

            {/* Chat Input Footer (hidden while unanswered Clarifying Q&A is active for clean vertical room) */}
            {(hasPrd ||
              !messages.some((m) => m.kind === "clarifying_questions")) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendChat(false);
                }}
                className="p-3 border-t border-[var(--border-subtle)] space-y-2.5 bg-[var(--bg-surface)] rounded-b-lg"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={chatMode === "revise_prd"}
                      onChange={(e) =>
                        setChatMode(
                          e.target.checked ? "revise_prd" : "ask_only"
                        )
                      }
                      className="w-4 h-4 accent-[var(--accent)]"
                    />
                    <span>Perbarui PRD otomatis</span>
                  </label>
                </div>

                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label htmlFor="workspace-chat-input" className="sr-only">
                      Tulis revisi atau pertanyaan tentang proyek
                    </label>
                    <textarea
                      id="workspace-chat-input"
                      rows={2}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      disabled={busyAction !== null}
                      placeholder={
                        hasPrd
                          ? "Minta revisi PRD (misal: tambah fitur cetak struk PDF)..."
                          : "Tulis catatan tambahan atau pertanyaan..."
                      }
                      className="w-full px-3 py-2 rounded-md text-sm bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busyAction !== null || !chatInput.trim()}
                    className="min-h-[44px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 shrink-0"
                  >
                    Kirim
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Right Pane: PRD Document */}
          <section
            aria-label="Dokumen PRD"
            className={`lg:col-span-7 min-w-0 ${
              mobileSplitView === "prd" ? "block" : "hidden lg:block"
            }`}
          >
            <PrdDocumentPane
              projectId={project.id}
              projectTitle={project.title}
              prdVersions={prdVersions}
              designVersionsQuery={designVersionsQuery}
              hasTasks={tasks.length > 0}
              isGeneratingTasks={busyAction === "tasks"}
              isGeneratingPrd={busyAction === "clarify" || busyAction === "chat"}
              progress={
                busyAction === "clarify" ||
                busyAction === "chat" ||
                busyAction === "tasks"
                  ? progressState
                  : null
              }
              onGenerateTasks={() => void handleGenerateTasks(false)}
              onSaveManualPrd={handleSaveManualPrd}
              onSkipToGeneratePrd={() => void handleClarifySubmit([], "", false)}
            />
          </section>
        </div>
      </div>

      {/* Tab Panel 2: App Flow & Database ERD (Mermaid) */}
      <div
        role="tabpanel"
        id="panel-flow"
        aria-labelledby="tab-flow"
        hidden={activeTab !== "flow"}
      >
        <FlowDiagramPane
          projectId={project.id}
          flows={flows}
          latestPrdVersion={latestPrdVersion}
          hasPrd={hasPrd}
          isBusy={busyAction === "flow"}
          progress={busyAction === "flow" ? progressState : null}
          onGenerateFlow={(inst) => handleGenerateFlow(inst, false)}
        />
      </div>

      {/* Tab Panel 3: Desain Spec & Prototype Canvas */}
      <div
        role="tabpanel"
        id="panel-design"
        aria-labelledby="tab-design"
        hidden={activeTab !== "design"}
      >
        <DesignCanvasPane
          project={project}
          designs={designs}
          designSpecs={designSpecs}
          latestPrdVersion={latestPrdVersion}
          suggestedScreens={suggestedScreens}
          selectedDesignVersions={selectedDesignVersions}
          onSelectDesignVersion={(screenId, versionNumber) =>
            setSelectedDesignVersions((prev) => ({
              ...prev,
              [screenId]: versionNumber,
            }))
          }
          preferredAgent={preferredAgent}
          hasPrd={hasPrd}
          isBusy={busyAction === "design"}
          isSpecBusy={busyAction === "design_spec"}
          progress={busyAction === "design" ? progressState : null}
          specProgress={busyAction === "design_spec" ? progressState : null}
          onGenerateDesignSpec={(p) => handleGenerateDesignSpec(p, false)}
          onImportDesignSpec={handleImportDesignSpec}
          onImportExternalHtml={handleImportExternalHtml}
          onGenerateScreen={(p) => handleGenerateScreen(p, false)}
          onReviseScreen={(p) => handleReviseScreen(p, false)}
          onDeleteScreen={handleDeleteScreen}
        />
      </div>

      {/* Tab Panel 3: Task Benchmark & Model Recommendations */}
      <div
        role="tabpanel"
        id="panel-tasks"
        aria-labelledby="tab-tasks"
        hidden={activeTab !== "tasks"}
      >
        <TaskBenchmarkPane
          project={project}
          latestPrd={prdVersions[0]}
          latestFlow={flows[0]}
          latestDesignSpec={designSpecs[0]}
          designs={designs}
          designVersionsQuery={designVersionsQuery}
          tasks={tasks}
          preferredAgent={preferredAgent}
          hasPrd={hasPrd}
          isGenerating={busyAction === "tasks"}
          generationProgress={busyAction === "tasks" ? progressState : null}
          isEnriching={isEnrichingTasks}
          enrichProgress={enrichProgress}
          onGenerateTasks={() => void handleGenerateTasks(false)}
          onEnrichSingleTask={handleEnrichSingleTask}
          onUpdateTask={handleUpdateTask}
        />
      </div>
    </div>
  );
}

function WorkspaceFallback() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-4">
      <div className="h-12 w-72 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 h-[480px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
        <div className="lg:col-span-7 h-[480px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
      </div>
      <p className="text-xs text-[var(--text-muted)]">
        Memuat workspace proyek...
      </p>
    </div>
  );
}

function ProjectWorkspaceRoute() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const initialTab: WorkspaceTab =
    tabParam === "design"
      ? "design"
      : tabParam === "flow"
      ? "flow"
      : tabParam === "tasks"
      ? "tasks"
      : "plan";

  return (
    <ProjectWorkspaceContent
      key={params.id}
      projectId={params.id}
      initialTab={initialTab}
    />
  );
}

export default function ProjectWorkspacePage() {
  return (
    <Suspense fallback={<WorkspaceFallback />}>
      <ProjectWorkspaceRoute />
    </Suspense>
  );
}
