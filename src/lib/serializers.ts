import type {
  designScreens,
  designSpecs,
  designVersions,
  messages,
  prdVersions,
  projectFlows,
  projects,
  settings,
  tasks,
} from "@/db/schema";
import { getEnvFallbackKey, maskApiKey, PROVIDER_PRESETS } from "@/lib/providers";
import { resolveModelRecommendation } from "@/lib/model-recommendations";
import type {
  DesignDevice,
  DesignScreen,
  DesignStylePreset,
  DesignVersion,
  ExecutionMode,
  GitWorkflowMode,
  ModelRecommendationDetail,
  ModelTier,
  PlannerMessage,
  PlannerPrdVersion,
  PlannerProject,
  PlannerTask,
  PrdSection,
  ProjectDesignSpecVersion,
  ProjectFlowVersion,
  ProjectStatus,
  ProviderId,
  PublicSettings,
  TaskComplexity,
  TaskStatus,
  ThemeMode,
} from "@/types/planner";

type SettingsRow = typeof settings.$inferSelect;
type ProjectRow = typeof projects.$inferSelect;
type MessageRow = typeof messages.$inferSelect;
type PrdVersionRow = typeof prdVersions.$inferSelect;
type TaskRow = typeof tasks.$inferSelect;
type DesignScreenRow = typeof designScreens.$inferSelect;
type DesignVersionRow = typeof designVersions.$inferSelect;
type ProjectFlowRow = typeof projectFlows.$inferSelect;
type DesignSpecRow = typeof designSpecs.$inferSelect;

export function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function serializeSettings(row: SettingsRow): PublicSettings & {
  hasEnvFallback: boolean;
} {
  const provider = row.provider as ProviderId;
  const preset = PROVIDER_PRESETS[provider] || PROVIDER_PRESETS.gemini;
  const fallbackKey = getEnvFallbackKey(provider);
  const activeKey = row.apiKey.trim() || fallbackKey;
  const hasUsableKey = !preset.requiresApiKey || activeKey.length > 0;
  const executionMode: ExecutionMode =
    row.executionMode === "simulation" || row.executionMode === "live"
      ? row.executionMode
      : "auto";

  const effectiveMode: "live" | "simulation" =
    executionMode === "simulation"
      ? "simulation"
      : executionMode === "live"
      ? "live"
      : hasUsableKey
      ? "live"
      : "simulation";

  const githubEnvFallback = process.env.GITHUB_TOKEN?.trim() || "";
  const activeGithubToken = row.githubToken.trim() || githubEnvFallback;

  return {
    provider,
    model: row.model,
    hasApiKey: activeKey.length > 0,
    maskedApiKey: row.apiKey.trim()
      ? maskApiKey(row.apiKey)
      : fallbackKey
      ? `ENV (${maskApiKey(fallbackKey)})`
      : "",
    hasGithubToken: activeGithubToken.length > 0,
    maskedGithubToken: row.githubToken.trim()
      ? maskApiKey(row.githubToken)
      : githubEnvFallback
      ? `ENV (${maskApiKey(githubEnvFallback)})`
      : "",
    hasGithubEnvFallback: githubEnvFallback.length > 0,
    baseUrl: row.baseUrl,
    theme: (row.theme === "light" ? "light" : "dark") as ThemeMode,
    preferredAgent: row.preferredAgent || "Antigravity",
    executionMode,
    effectiveMode,
    updatedAt: row.updatedAt,
    hasEnvFallback: fallbackKey.length > 0,
  };
}

export function serializeProject(row: ProjectRow): PlannerProject {
  const gitWorkflowMode: GitWorkflowMode =
    row.gitWorkflowMode === "none" ||
    row.gitWorkflowMode === "solo_dev" ||
    row.gitWorkflowMode === "feature_branch"
      ? row.gitWorkflowMode
      : "solo_dev";

  return {
    id: row.id,
    title: row.title,
    idea: row.idea,
    status: row.status as ProjectStatus,
    techStackSummary: row.techStackSummary,
    recommendedTarget: row.recommendedTarget,
    gitWorkflowMode,
    githubRepo: row.githubRepo || "",
    workspacePath: row.workspacePath || "",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function serializeMessage(row: MessageRow): PlannerMessage {
  return {
    id: row.id,
    projectId: row.projectId,
    role: row.role as PlannerMessage["role"],
    content: row.content,
    kind: row.kind as PlannerMessage["kind"],
    metadata: safeJsonParse<PlannerMessage["metadata"]>(row.metadataJson, {}),
    createdAt: row.createdAt,
  };
}

export function serializePrdVersion(row: PrdVersionRow): PlannerPrdVersion {
  return {
    id: row.id,
    projectId: row.projectId,
    versionNumber: row.versionNumber,
    title: row.title,
    summary: row.summary,
    markdown: row.markdown,
    sections: safeJsonParse<PrdSection[]>(row.sectionsJson, []),
    createdAt: row.createdAt,
  };
}

export function serializeTask(row: TaskRow): PlannerTask {
  const complexity = (
    ["low", "medium", "high"].includes(row.complexity)
      ? row.complexity
      : "medium"
  ) as TaskComplexity;
  const recommendedTier = (
    ["fast", "balanced", "reasoning", "frontend"].includes(row.recommendedTier)
      ? row.recommendedTier
      : "balanced"
  ) as ModelTier;

  const parsedRec = safeJsonParse<Partial<ModelRecommendationDetail>>(
    row.recommendedModelsJson,
    {}
  );
  const fallbackRec = resolveModelRecommendation(
    complexity,
    recommendedTier,
    parsedRec.reason
  );

  return {
    id: row.id,
    projectId: row.projectId,
    phaseNumber: row.phaseNumber,
    phaseTitle: row.phaseTitle,
    orderIndex: row.orderIndex,
    code: row.code,
    title: row.title,
    description: row.description,
    complexity,
    recommendedTier,
    recommendation: {
      ...fallbackRec,
      ...parsedRec,
      promptEnriched: parsedRec.promptEnriched ?? true,
      recommendedModels:
        Array.isArray(parsedRec.recommendedModels) &&
        parsedRec.recommendedModels.length > 0
          ? parsedRec.recommendedModels
          : fallbackRec.recommendedModels,
    },
    antigravityPrompt: row.antigravityPrompt,
    acceptanceCriteria: safeJsonParse<string[]>(row.acceptanceCriteriaJson, []),
    status: (
      ["todo", "in_progress", "done", "failed"].includes(row.status)
        ? row.status
        : "todo"
    ) as TaskStatus,
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function serializeDesignVersion(row: DesignVersionRow): DesignVersion {
  return {
    id: row.id,
    screenId: row.screenId,
    versionNumber: row.versionNumber,
    prompt: row.prompt,
    summary: row.summary,
    html: row.html,
    createdAt: row.createdAt,
  };
}

export function serializeDesignScreen(
  row: DesignScreenRow,
  versions: DesignVersionRow[]
): DesignScreen {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    slug: row.slug,
    device: (row.device === "desktop" ? "desktop" : "mobile") as DesignDevice,
    stylePreset: (
      ["auto", "clean", "dark", "editorial"].includes(row.stylePreset)
        ? row.stylePreset
        : "auto"
    ) as DesignStylePreset,
    orderIndex: row.orderIndex,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    versions: versions.map(serializeDesignVersion),
  };
}

export function serializeProjectFlow(row: ProjectFlowRow): ProjectFlowVersion {
  return {
    id: row.id,
    projectId: row.projectId,
    prdVersionNumber: row.prdVersionNumber,
    versionNumber: row.versionNumber,
    summary: row.summary,
    userFlowMermaid: row.userFlowMermaid,
    erdMermaid: row.erdMermaid,
    routeMapMarkdown: row.routeMapMarkdown,
    markdown: row.markdown,
    createdAt: row.createdAt,
  };
}

export function serializeDesignSpec(
  row: DesignSpecRow
): ProjectDesignSpecVersion {
  return {
    id: row.id,
    projectId: row.projectId,
    prdVersionNumber: row.prdVersionNumber,
    versionNumber: row.versionNumber,
    stylePreset: (
      ["auto", "clean", "dark", "editorial"].includes(row.stylePreset)
        ? row.stylePreset
        : "auto"
    ) as DesignStylePreset,
    summary: row.summary,
    markdown: row.markdown,
    externalPrompt: row.externalPrompt,
    createdAt: row.createdAt,
  };
}
