export type ProviderId =
  | "gemini"
  | "antigravity_cli"
  | "openrouter"
  | "groq"
  | "openai"
  | "ollama"
  | "custom";

export type ThemeMode = "dark" | "light";

export type ExecutionMode = "auto" | "simulation" | "live";

export type GitWorkflowMode = "none" | "solo_dev" | "feature_branch";

export type ProjectStatus =
  | "clarifying"
  | "planned"
  | "in_progress"
  | "completed";

export type MessageKind =
  | "chat"
  | "clarifying_questions"
  | "clarifying_answers"
  | "prd_update"
  | "error";

export type TaskComplexity = "low" | "medium" | "high";

export type ModelTier = "fast" | "balanced" | "reasoning" | "frontend";

export type TaskStatus = "todo" | "in_progress" | "done" | "failed";

export type DesignDevice = "mobile" | "desktop";

export type DesignStylePreset = "auto" | "clean" | "dark" | "editorial";

export type TemplateCategory = "starter_stack" | "app" | "custom";

export interface TemplateTaskSeed {
  phaseNumber: number;
  phaseTitle: string;
  code: string;
  title: string;
  description: string;
  complexity: TaskComplexity;
  recommendedTier: ModelTier;
  modelReason: string;
  acceptanceCriteria: string[];
  antigravityPrompt: string;
}

export interface TemplateFlowSeed {
  summary: string;
  userFlowMermaid: string;
  erdMermaid: string;
  routeMapMarkdown: string;
  markdown: string;
}

export interface TemplateDesignSpecSeed {
  stylePreset: DesignStylePreset;
  summary: string;
  markdown: string;
  externalPrompt: string;
}

export interface StarterTemplate {
  id: string;
  slug: string;
  title: string;
  summary: string;
  category: TemplateCategory;
  stack: string[];
  recommendedTarget: string;
  folderTree: string;
  installPrompt: string;
  prdSections: PrdSection[];
  tasks: TemplateTaskSeed[];
  flow?: TemplateFlowSeed;
  designSpec?: TemplateDesignSpecSeed;
  isCustom: boolean;
  sourceProjectId?: string;
  createdAt: number;
}

export interface BlueprintExportPayload {
  schemaVersion: 1;
  exportedAt: string;
  blueprint: {
    title: string;
    summary: string;
    stack: string[];
    recommendedTarget: string;
    folderTree: string;
    installPrompt: string;
    prdSections: PrdSection[];
    tasks: TemplateTaskSeed[];
    flow?: TemplateFlowSeed;
    designSpec?: TemplateDesignSpecSeed;
  };
}

export interface DesignVersion {
  id: string;
  screenId: string;
  versionNumber: number;
  prompt: string;
  summary: string;
  html: string;
  createdAt: number;
}

export interface DesignScreen {
  id: string;
  projectId: string;
  name: string;
  slug: string;
  device: DesignDevice;
  stylePreset: DesignStylePreset;
  orderIndex: number;
  createdAt: number;
  updatedAt: number;
  versions: DesignVersion[];
}

export interface ProjectFlowVersion {
  id: string;
  projectId: string;
  prdVersionNumber: number;
  versionNumber: number;
  summary: string;
  userFlowMermaid: string;
  erdMermaid: string;
  routeMapMarkdown: string;
  markdown: string;
  createdAt: number;
}

export interface ProjectDesignSpecVersion {
  id: string;
  projectId: string;
  prdVersionNumber: number;
  versionNumber: number;
  stylePreset: DesignStylePreset;
  summary: string;
  markdown: string;
  externalPrompt: string;
  createdAt: number;
}

export interface ClarifyingOption {
  id: string;
  label: string;
  description?: string;
  recommended?: boolean;
}

export interface ClarifyingQuestion {
  id: string;
  question: string;
  allowMultiple?: boolean;
  options: ClarifyingOption[];
}

export interface ClarifyingAnswer {
  questionId: string;
  question: string;
  selectedLabels: string[];
  customNote?: string;
}

export interface PrdSection {
  id: string;
  slug: string;
  title: string;
  content: string;
}

export interface ModelRecommendationDetail {
  tier: ModelTier;
  tierLabel: string;
  antigravityLabel: string;
  recommendedModels: string[];
  reason: string;
  promptEnriched?: boolean;
}

export interface PlannerProject {
  id: string;
  title: string;
  idea: string;
  status: ProjectStatus;
  techStackSummary: string;
  recommendedTarget: string;
  gitWorkflowMode: GitWorkflowMode;
  githubRepo: string;
  workspacePath: string;
  createdAt: number;
  updatedAt: number;
}

export interface PlannerMessage {
  id: string;
  projectId: string;
  role: "user" | "assistant" | "system";
  content: string;
  kind: MessageKind;
  metadata: {
    questions?: ClarifyingQuestion[];
    answers?: ClarifyingAnswer[];
    versionNumber?: number;
    simulated?: boolean;
  };
  createdAt: number;
}

export interface PlannerPrdVersion {
  id: string;
  projectId: string;
  versionNumber: number;
  title: string;
  summary: string;
  markdown: string;
  sections: PrdSection[];
  createdAt: number;
}

export interface PlannerTask {
  id: string;
  projectId: string;
  phaseNumber: number;
  phaseTitle: string;
  orderIndex: number;
  code: string;
  title: string;
  description: string;
  complexity: TaskComplexity;
  recommendedTier: ModelTier;
  recommendation: ModelRecommendationDetail;
  antigravityPrompt: string;
  acceptanceCriteria: string[];
  status: TaskStatus;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export interface PublicSettings {
  provider: ProviderId;
  model: string;
  hasApiKey: boolean;
  maskedApiKey: string;
  hasGithubToken: boolean;
  maskedGithubToken: string;
  hasGithubEnvFallback?: boolean;
  baseUrl: string;
  theme: ThemeMode;
  preferredAgent: string;
  executionMode: ExecutionMode;
  effectiveMode: "live" | "simulation";
  updatedAt: number;
}
