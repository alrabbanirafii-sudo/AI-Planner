import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq } from "drizzle-orm";
import { decryptSecret, encryptSecret, isEncryptedSecret } from "@/lib/crypto";
import * as schema from "./schema";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "ai-planner.db");

type DbInstance = ReturnType<typeof drizzle<typeof schema>>;

const globalForDb = globalThis as unknown as {
  __aiPlannerSqlite?: Database.Database;
  __aiPlannerDb?: DbInstance;
  __aiPlannerSchemaReady?: boolean;
};

function ensureSchema(sqlite: Database.Database) {
  if (globalForDb.__aiPlannerSchemaReady) return;

  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL DEFAULT 'gemini',
      model TEXT NOT NULL DEFAULT 'gemini-3.5-flash-lite',
      api_key TEXT NOT NULL DEFAULT '',
      github_token TEXT NOT NULL DEFAULT '',
      base_url TEXT NOT NULL DEFAULT '',
      theme TEXT NOT NULL DEFAULT 'dark',
      preferred_agent TEXT NOT NULL DEFAULT 'Antigravity',
      execution_mode TEXT NOT NULL DEFAULT 'auto',
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'local',
      title TEXT NOT NULL,
      idea TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'clarifying',
      tech_stack_summary TEXT NOT NULL DEFAULT '',
      recommended_target TEXT NOT NULL DEFAULT '',
      git_workflow_mode TEXT NOT NULL DEFAULT 'solo_dev',
      github_repo TEXT NOT NULL DEFAULT '',
      workspace_path TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'chat',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS prd_versions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      markdown TEXT NOT NULL,
      sections_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      phase_number INTEGER NOT NULL,
      phase_title TEXT NOT NULL,
      order_index INTEGER NOT NULL,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      complexity TEXT NOT NULL DEFAULT 'medium',
      recommended_tier TEXT NOT NULL DEFAULT 'balanced',
      recommended_models_json TEXT NOT NULL DEFAULT '{}',
      antigravity_prompt TEXT NOT NULL,
      acceptance_criteria_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'todo',
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS design_screens (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      device TEXT NOT NULL DEFAULT 'mobile',
      style_preset TEXT NOT NULL DEFAULT 'auto',
      order_index INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS design_versions (
      id TEXT PRIMARY KEY,
      screen_id TEXT NOT NULL REFERENCES design_screens(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      prompt TEXT NOT NULL,
      summary TEXT NOT NULL,
      html TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS custom_templates (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'local',
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      stack_json TEXT NOT NULL DEFAULT '[]',
      recommended_target TEXT NOT NULL DEFAULT 'Web App Fullstack',
      folder_tree TEXT NOT NULL,
      install_prompt TEXT NOT NULL,
      prd_sections_json TEXT NOT NULL DEFAULT '[]',
      tasks_json TEXT NOT NULL DEFAULT '[]',
      flow_json TEXT NOT NULL DEFAULT '',
      design_spec_json TEXT NOT NULL DEFAULT '',
      source_project_id TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_flows (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      prd_version_number INTEGER NOT NULL DEFAULT 0,
      version_number INTEGER NOT NULL,
      summary TEXT NOT NULL,
      user_flow_mermaid TEXT NOT NULL,
      erd_mermaid TEXT NOT NULL,
      route_map_markdown TEXT NOT NULL DEFAULT '',
      markdown TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS design_specs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      prd_version_number INTEGER NOT NULL DEFAULT 0,
      version_number INTEGER NOT NULL,
      style_preset TEXT NOT NULL DEFAULT 'auto',
      summary TEXT NOT NULL,
      markdown TEXT NOT NULL,
      external_prompt TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_messages_project ON messages(project_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_prd_project ON prd_versions(project_id, version_number);
    CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id, phase_number, order_index);
    CREATE INDEX IF NOT EXISTS idx_design_screens_project ON design_screens(project_id, order_index);
    CREATE INDEX IF NOT EXISTS idx_design_versions_screen ON design_versions(screen_id, version_number);
    CREATE INDEX IF NOT EXISTS idx_flows_project ON project_flows(project_id, version_number);
    CREATE INDEX IF NOT EXISTS idx_design_specs_project ON design_specs(project_id, version_number);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_custom_templates_slug ON custom_templates(slug);
  `);

  const settingsCols = sqlite
    .prepare("PRAGMA table_info(settings)")
    .all() as Array<{ name: string }>;
  if (!settingsCols.some((c) => c.name === "execution_mode")) {
    sqlite.exec(
      "ALTER TABLE settings ADD COLUMN execution_mode TEXT NOT NULL DEFAULT 'auto';"
    );
  }
  if (!settingsCols.some((c) => c.name === "github_token")) {
    sqlite.exec(
      "ALTER TABLE settings ADD COLUMN github_token TEXT NOT NULL DEFAULT '';"
    );
  }

  const projectCols = sqlite
    .prepare("PRAGMA table_info(projects)")
    .all() as Array<{ name: string }>;
  if (!projectCols.some((c) => c.name === "user_id")) {
    sqlite.exec(
      "ALTER TABLE projects ADD COLUMN user_id TEXT NOT NULL DEFAULT 'local';"
    );
  }
  if (!projectCols.some((c) => c.name === "git_workflow_mode")) {
    sqlite.exec(
      "ALTER TABLE projects ADD COLUMN git_workflow_mode TEXT NOT NULL DEFAULT 'solo_dev';"
    );
  }
  if (!projectCols.some((c) => c.name === "github_repo")) {
    sqlite.exec(
      "ALTER TABLE projects ADD COLUMN github_repo TEXT NOT NULL DEFAULT '';"
    );
  }
  if (!projectCols.some((c) => c.name === "workspace_path")) {
    sqlite.exec(
      "ALTER TABLE projects ADD COLUMN workspace_path TEXT NOT NULL DEFAULT '';"
    );
  }

  const templateCols = sqlite
    .prepare("PRAGMA table_info(custom_templates)")
    .all() as Array<{ name: string }>;
  if (!templateCols.some((c) => c.name === "user_id")) {
    sqlite.exec(
      "ALTER TABLE custom_templates ADD COLUMN user_id TEXT NOT NULL DEFAULT 'local';"
    );
  }
  if (!templateCols.some((c) => c.name === "flow_json")) {
    sqlite.exec(
      "ALTER TABLE custom_templates ADD COLUMN flow_json TEXT NOT NULL DEFAULT '';"
    );
  }
  if (!templateCols.some((c) => c.name === "design_spec_json")) {
    sqlite.exec(
      "ALTER TABLE custom_templates ADD COLUMN design_spec_json TEXT NOT NULL DEFAULT '';"
    );
  }

  globalForDb.__aiPlannerSchemaReady = true;
}

export function getDb(): DbInstance {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!globalForDb.__aiPlannerSqlite) {
    globalForDb.__aiPlannerSqlite = new Database(DB_PATH);
  }

  ensureSchema(globalForDb.__aiPlannerSqlite);

  if (!globalForDb.__aiPlannerDb) {
    globalForDb.__aiPlannerDb = drizzle(globalForDb.__aiPlannerSqlite, { schema });
  }

  return globalForDb.__aiPlannerDb;
}

export function getOrCreateSettings() {
  const db = getDb();
  const existing = db
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.id, "default"))
    .get();

  if (existing) {
    const patch: Partial<typeof schema.settings.$inferInsert> = {};
    if (existing.apiKey.trim() && !isEncryptedSecret(existing.apiKey)) {
      patch.apiKey = encryptSecret(existing.apiKey);
    }
    if (
      existing.githubToken.trim() &&
      !isEncryptedSecret(existing.githubToken)
    ) {
      patch.githubToken = encryptSecret(existing.githubToken);
    }
    if (Object.keys(patch).length > 0) {
      db.update(schema.settings)
        .set(patch)
        .where(eq(schema.settings.id, "default"))
        .run();
    }
    return {
      ...existing,
      apiKey: decryptSecret(existing.apiKey),
      githubToken: decryptSecret(existing.githubToken),
    };
  }

  const now = Date.now();
  const defaults = {
    id: "default",
    provider: "gemini",
    model: "gemini-3.5-flash-lite",
    apiKey: "",
    githubToken: "",
    baseUrl: "",
    theme: "dark",
    preferredAgent: "Antigravity",
    executionMode: "auto",
    updatedAt: now,
  };

  db.insert(schema.settings).values(defaults).run();
  return defaults;
}
