import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const settings = sqliteTable("settings", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull().default("gemini"),
  model: text("model").notNull().default("gemini-3.5-flash-lite"),
  apiKey: text("api_key").notNull().default(""),
  githubToken: text("github_token").notNull().default(""),
  baseUrl: text("base_url").notNull().default(""),
  theme: text("theme").notNull().default("dark"),
  preferredAgent: text("preferred_agent").notNull().default("Antigravity"),
  executionMode: text("execution_mode").notNull().default("auto"),
  updatedAt: integer("updated_at").notNull(),
});

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().default("local"),
  title: text("title").notNull(),
  idea: text("idea").notNull(),
  status: text("status").notNull().default("clarifying"),
  techStackSummary: text("tech_stack_summary").notNull().default(""),
  recommendedTarget: text("recommended_target").notNull().default(""),
  gitWorkflowMode: text("git_workflow_mode").notNull().default("solo_dev"),
  githubRepo: text("github_repo").notNull().default(""),
  workspacePath: text("workspace_path").notNull().default(""),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const messages = sqliteTable("messages", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  kind: text("kind").notNull().default("chat"),
  metadataJson: text("metadata_json").notNull().default("{}"),
  createdAt: integer("created_at").notNull(),
});

export const prdVersions = sqliteTable("prd_versions", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  versionNumber: integer("version_number").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  markdown: text("markdown").notNull(),
  sectionsJson: text("sections_json").notNull().default("[]"),
  createdAt: integer("created_at").notNull(),
});

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  phaseNumber: integer("phase_number").notNull(),
  phaseTitle: text("phase_title").notNull(),
  orderIndex: integer("order_index").notNull(),
  code: text("code").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  complexity: text("complexity").notNull().default("medium"),
  recommendedTier: text("recommended_tier").notNull().default("balanced"),
  recommendedModelsJson: text("recommended_models_json").notNull().default("{}"),
  antigravityPrompt: text("antigravity_prompt").notNull(),
  acceptanceCriteriaJson: text("acceptance_criteria_json").notNull().default("[]"),
  status: text("status").notNull().default("todo"),
  notes: text("notes").notNull().default(""),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const customTemplates = sqliteTable("custom_templates", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().default("local"),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  stackJson: text("stack_json").notNull().default("[]"),
  recommendedTarget: text("recommended_target").notNull().default("Web App Fullstack"),
  folderTree: text("folder_tree").notNull(),
  installPrompt: text("install_prompt").notNull(),
  prdSectionsJson: text("prd_sections_json").notNull().default("[]"),
  tasksJson: text("tasks_json").notNull().default("[]"),
  flowJson: text("flow_json").notNull().default(""),
  designSpecJson: text("design_spec_json").notNull().default(""),
  sourceProjectId: text("source_project_id").notNull().default(""),
  createdAt: integer("created_at").notNull(),
});

export const designScreens = sqliteTable("design_screens", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  device: text("device").notNull().default("mobile"),
  stylePreset: text("style_preset").notNull().default("auto"),
  orderIndex: integer("order_index").notNull().default(1),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const designVersions = sqliteTable("design_versions", {
  id: text("id").primaryKey(),
  screenId: text("screen_id")
    .notNull()
    .references(() => designScreens.id, { onDelete: "cascade" }),
  versionNumber: integer("version_number").notNull(),
  prompt: text("prompt").notNull(),
  summary: text("summary").notNull(),
  html: text("html").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const projectFlows = sqliteTable("project_flows", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  prdVersionNumber: integer("prd_version_number").notNull().default(0),
  versionNumber: integer("version_number").notNull(),
  summary: text("summary").notNull(),
  userFlowMermaid: text("user_flow_mermaid").notNull(),
  erdMermaid: text("erd_mermaid").notNull(),
  routeMapMarkdown: text("route_map_markdown").notNull().default(""),
  markdown: text("markdown").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const designSpecs = sqliteTable("design_specs", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  prdVersionNumber: integer("prd_version_number").notNull().default(0),
  versionNumber: integer("version_number").notNull(),
  stylePreset: text("style_preset").notNull().default("auto"),
  summary: text("summary").notNull(),
  markdown: text("markdown").notNull(),
  externalPrompt: text("external_prompt").notNull(),
  createdAt: integer("created_at").notNull(),
});
