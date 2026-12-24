import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { getDb, getOrCreateSettings } from "@/db";
import { projects, tasks } from "@/db/schema";
import {
  buildAgentKickoffPrompt,
  buildAgentsMd,
  buildTasksMarkdown,
  slugifyFilename,
} from "@/lib/export-builder";
import { loadProjectBundle } from "@/lib/project-loader";

export interface LocalGitStatus {
  configured: boolean;
  exists: boolean;
  isGitRepo: boolean;
  branch: string;
  dirtyCount: number;
  lastCommit: string;
  remoteUrl: string;
  error?: string;
}

export interface GithubUserInfo {
  ok: true;
  login: string;
  name: string;
  htmlUrl: string;
}

export interface GithubCreatedRepo {
  fullName: string;
  htmlUrl: string;
  cloneUrl: string;
  isPrivate: boolean;
}

export interface GithubCreatedPr {
  number: number;
  htmlUrl: string;
  title: string;
  state: string;
}

const GITHUB_API_BASE = "https://api.github.com";

export function normalizeGithubRepo(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  let candidate = trimmed;
  if (/^https?:\/\//i.test(candidate)) {
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      throw new Error("Format URL repo GitHub tidak valid.");
    }
    if (!/^(www\.)?github\.com$/i.test(parsed.hostname)) {
      throw new Error("URL repo harus mengarah ke github.com.");
    }
    candidate = parsed.pathname.replace(/^\/+/, "");
  } else if (/^git@github\.com:/i.test(candidate)) {
    candidate = candidate.replace(/^git@github\.com:/i, "");
  }

  candidate = candidate.replace(/\.git$/i, "").replace(/\/+$/, "");

  const parts = candidate.split("/");
  if (parts.length !== 2) {
    throw new Error("Format repo GitHub harus owner/nama-repo atau URL GitHub.");
  }
  const [owner, repo] = parts;
  if (
    !owner ||
    !repo ||
    !/^[A-Za-z0-9_.-]+$/.test(owner) ||
    !/^[A-Za-z0-9_.-]+$/.test(repo) ||
    owner === "." ||
    owner === ".." ||
    repo === "." ||
    repo === ".."
  ) {
    throw new Error("Nama owner atau repository GitHub tidak valid.");
  }

  return `${owner}/${repo}`;
}

export function validateWorkspacePath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  if (!path.isAbsolute(trimmed)) {
    throw new Error(
      "Path folder proyek lokal harus berupa path absolut (contoh: C:\\CODING\\kosku-app)."
    );
  }

  const resolved = path.resolve(trimmed);
  const forbiddenDataDir = path.resolve(process.cwd(), "data");
  const isSameOrInside = (target: string, base: string) =>
    target.toLowerCase() === base.toLowerCase() ||
    target.toLowerCase().startsWith(`${base.toLowerCase()}${path.sep}`);

  if (isSameOrInside(resolved, forbiddenDataDir)) {
    throw new Error(
      "Folder target tidak boleh berada di dalam direktori data internal AI-Planner."
    );
  }

  const segments = resolved.split(path.sep).map((s) => s.toLowerCase());
  if (segments.includes(".git")) {
    throw new Error("Folder target tidak boleh mengarah ke dalam direktori .git.");
  }

  return resolved;
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    timeout: 4000,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

export function getLocalGitStatus(workspacePath: string): LocalGitStatus {
  const trimmed = workspacePath.trim();
  if (!trimmed) {
    return {
      configured: false,
      exists: false,
      isGitRepo: false,
      branch: "",
      dirtyCount: 0,
      lastCommit: "",
      remoteUrl: "",
    };
  }

  let resolved: string;
  try {
    resolved = validateWorkspacePath(trimmed);
  } catch (err) {
    return {
      configured: true,
      exists: false,
      isGitRepo: false,
      branch: "",
      dirtyCount: 0,
      lastCommit: "",
      remoteUrl: "",
      error: err instanceof Error ? err.message : "Path workspace tidak valid.",
    };
  }

  if (!fs.existsSync(/*turbopackIgnore: true*/ resolved)) {
    return {
      configured: true,
      exists: false,
      isGitRepo: false,
      branch: "",
      dirtyCount: 0,
      lastCommit: "",
      remoteUrl: "",
    };
  }

  try {
    const stat = fs.statSync(/*turbopackIgnore: true*/ resolved);
    if (!stat.isDirectory()) {
      return {
        configured: true,
        exists: false,
        isGitRepo: false,
        branch: "",
        dirtyCount: 0,
        lastCommit: "",
        remoteUrl: "",
        error: "Path yang dimasukkan bukan sebuah folder.",
      };
    }
  } catch {
    return {
      configured: true,
      exists: false,
      isGitRepo: false,
      branch: "",
      dirtyCount: 0,
      lastCommit: "",
      remoteUrl: "",
      error: "Folder tidak dapat diakses.",
    };
  }

  let isGitRepo = false;
  try {
    isGitRepo = runGit(resolved, ["rev-parse", "--is-inside-work-tree"]) === "true";
  } catch {
    return {
      configured: true,
      exists: true,
      isGitRepo: false,
      branch: "",
      dirtyCount: 0,
      lastCommit: "",
      remoteUrl: "",
    };
  }

  if (!isGitRepo) {
    return {
      configured: true,
      exists: true,
      isGitRepo: false,
      branch: "",
      dirtyCount: 0,
      lastCommit: "",
      remoteUrl: "",
    };
  }

  let branch = "";
  try {
    branch = runGit(resolved, ["branch", "--show-current"]);
    if (!branch) {
      branch = runGit(resolved, ["rev-parse", "--short", "HEAD"]);
    }
  } catch {
    branch = "(belum ada commit)";
  }

  let dirtyCount = 0;
  try {
    const statusOut = runGit(resolved, ["status", "--porcelain"]);
    dirtyCount = statusOut
      ? statusOut.split(/\r?\n/).filter((l) => l.trim().length > 0).length
      : 0;
  } catch {
    dirtyCount = 0;
  }

  let lastCommit = "";
  try {
    lastCommit = runGit(resolved, ["log", "-1", "--oneline"]);
  } catch {
    lastCommit = "";
  }

  let remoteUrl = "";
  try {
    remoteUrl = runGit(resolved, ["remote", "get-url", "origin"]);
  } catch {
    remoteUrl = "";
  }

  return {
    configured: true,
    exists: true,
    isGitRepo: true,
    branch,
    dirtyCount,
    lastCommit,
    remoteUrl,
  };
}

export function parseTaskStatusesFromMarkdown(
  markdown: string
): Map<string, "done" | "failed" | "todo"> {
  const result = new Map<string, "done" | "failed" | "todo">();
  const regex = /^(?:#{2,4}\s+|[-*]\s+)\[([xX!\s])\]\s+`?([A-Za-z]+-\d+)`?\b/gm;
  for (const match of markdown.matchAll(regex)) {
    const marker = match[1].toLowerCase();
    const code = match[2].toUpperCase();
    if (marker === "x") {
      result.set(code, "done");
    } else if (marker === "!") {
      result.set(code, "failed");
    } else if (!result.has(code)) {
      result.set(code, "todo");
    }
  }
  return result;
}

export function syncTaskStatusesFromWorkspace(
  projectId: string,
  overridePath?: string
): {
  syncedCount: number;
  totalMatched: number;
  taskFileFound: boolean;
} {
  const db = getDb();
  const project = db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();
  if (!project) {
    throw new Error("Proyek tidak ditemukan.");
  }

  const rawPath = (overridePath ?? project.workspacePath ?? "").trim();
  if (!rawPath) {
    return { syncedCount: 0, totalMatched: 0, taskFileFound: false };
  }

  const targetDir = validateWorkspacePath(rawPath);
  if (!targetDir) {
    return { syncedCount: 0, totalMatched: 0, taskFileFound: false };
  }

  const tasksPath = path.join(/*turbopackIgnore: true*/ targetDir, "TASKS.md");
  if (!fs.existsSync(/*turbopackIgnore: true*/ tasksPath)) {
    return { syncedCount: 0, totalMatched: 0, taskFileFound: false };
  }

  const markdown = fs.readFileSync(/*turbopackIgnore: true*/ tasksPath, "utf8");
  const parsed = parseTaskStatusesFromMarkdown(markdown);
  if (parsed.size === 0) {
    return { syncedCount: 0, totalMatched: 0, taskFileFound: true };
  }

  const projectTasks = db
    .select()
    .from(tasks)
    .where(eq(tasks.projectId, projectId))
    .all();

  const now = Date.now();
  let totalMatched = 0;
  let syncedCount = 0;

  for (const task of projectTasks) {
    const fileStatus = parsed.get(task.code.toUpperCase());
    if (!fileStatus) continue;
    totalMatched += 1;

    if (fileStatus === "done" && task.status !== "done") {
      db.update(tasks)
        .set({ status: "done", updatedAt: now })
        .where(and(eq(tasks.id, task.id), eq(tasks.projectId, projectId)))
        .run();
      syncedCount += 1;
    } else if (
      fileStatus === "failed" &&
      (task.status === "todo" || task.status === "in_progress")
    ) {
      db.update(tasks)
        .set({ status: "failed", updatedAt: now })
        .where(and(eq(tasks.id, task.id), eq(tasks.projectId, projectId)))
        .run();
      syncedCount += 1;
    }
  }

  if (syncedCount > 0) {
    const refreshedTasks = db
      .select({ status: tasks.status })
      .from(tasks)
      .where(eq(tasks.projectId, projectId))
      .all();
    const allDone =
      refreshedTasks.length > 0 &&
      refreshedTasks.every((t) => t.status === "done");

    db.update(projects)
      .set({
        ...(allDone && project.status !== "completed"
          ? { status: "completed" }
          : {}),
        updatedAt: now,
      })
      .where(eq(projects.id, projectId))
      .run();
  }

  return { syncedCount, totalMatched, taskFileFound: true };
}

export function syncProjectDocsToWorkspace(
  projectId: string,
  overridePath?: string
): {
  synced: true;
  targetDir: string;
  fileCount: number;
  files: string[];
  pulledTaskUpdates: number;
} {
  let pulledTaskUpdates = 0;
  const initialBundle = loadProjectBundle(projectId);
  if (!initialBundle) {
    throw new Error("Proyek tidak ditemukan.");
  }

  const rawPath = overridePath ?? initialBundle.project.workspacePath;
  const targetDir = validateWorkspacePath(rawPath);
  if (!targetDir) {
    throw new Error(
      "Folder proyek lokal belum diatur. Isi path folder proyek terlebih dahulu."
    );
  }

  try {
    const pulled = syncTaskStatusesFromWorkspace(projectId, targetDir);
    pulledTaskUpdates = pulled.syncedCount;
  } catch {
    pulledTaskUpdates = 0;
  }

  const bundle =
    pulledTaskUpdates > 0
      ? loadProjectBundle(projectId) || initialBundle
      : initialBundle;

  const settingsRow = getOrCreateSettings();
  const preferredAgent = settingsRow.preferredAgent || "Antigravity";
  const latestPrd = bundle.prdVersions[0];
  const latestFlow = bundle.flows[0];
  const latestDesignSpec = bundle.designSpecs[0];
  const contextExtras = {
    latestFlow,
    latestDesignSpec,
    designs: bundle.designs,
  };

  fs.mkdirSync(targetDir, { recursive: true });
  const writtenFiles: string[] = [];

  const writeDoc = (relPath: string, content: string) => {
    const fullPath = path.join(targetDir, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, "utf8");
    writtenFiles.push(relPath.replace(/\\/g, "/"));
  };

  writeDoc(
    "PRD.md",
    latestPrd?.markdown ||
      `# PRD: ${bundle.project.title}\n\nIde awal:\n${bundle.project.idea}\n`
  );
  writeDoc(
    "AGENTS.md",
    buildAgentsMd({
      project: bundle.project,
      latestPrd,
      latestFlow,
      latestDesignSpec,
      designs: bundle.designs,
    })
  );
  if (latestFlow) {
    writeDoc("FLOW.md", latestFlow.markdown);
  }
  if (latestDesignSpec) {
    writeDoc("DESIGN.md", latestDesignSpec.markdown);
  }
  writeDoc(
    "TASKS.md",
    buildTasksMarkdown(bundle.project, bundle.tasks, contextExtras)
  );
  writeDoc(
    "ANTIGRAVITY_START_PROMPT.md",
    buildAgentKickoffPrompt(
      bundle.project,
      latestPrd,
      bundle.tasks,
      preferredAgent,
      contextExtras
    )
  );

  for (const task of bundle.tasks) {
    const safeCode = slugifyFilename(task.code).toUpperCase();
    const promptDoc = [
      `# ${task.code}: ${task.title}`,
      "",
      `- Fase: Fase ${task.phaseNumber} (${task.phaseTitle})`,
      `- Kompleksitas: ${task.complexity.toUpperCase()}`,
      `- Rekomendasi Model: ${task.recommendation.antigravityLabel} (${task.recommendation.recommendedModels.join(", ")})`,
      `- Alasan: ${task.recommendation.reason}`,
      "",
      "## Prompt Siap Paste",
      "",
      "```text",
      task.antigravityPrompt,
      "```",
      "",
    ].join("\n");
    writeDoc(path.join("prompts", `${safeCode}.md`), promptDoc);
  }

  for (const screen of bundle.designs) {
    const chosenVer = screen.versions[0];
    if (chosenVer) {
      const safeScreenSlug = slugifyFilename(
        screen.slug || screen.name || "screen"
      );
      writeDoc(
        path.join("designs", `${safeScreenSlug}-v${chosenVer.versionNumber}.html`),
        chosenVer.html
      );
    }
  }

  return {
    synced: true,
    targetDir,
    fileCount: writtenFiles.length,
    files: writtenFiles,
    pulledTaskUpdates,
  };
}

export function resolveActiveGithubToken(): string {
  const settingsRow = getOrCreateSettings();
  return (
    settingsRow.githubToken.trim() || process.env.GITHUB_TOKEN?.trim() || ""
  );
}

async function githubRequest<T>(
  endpoint: string,
  token: string,
  init: RequestInit = {}
): Promise<T> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new Error(
      "GitHub Personal Access Token belum diatur. Tambahkan di halaman Settings."
    );
  }

  const res = await fetch(`${GITHUB_API_BASE}${endpoint}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${cleanToken}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "AI-Planner-Local",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as {
      message?: string;
      errors?: Array<{ message?: string }>;
    } | null;

    if (res.status === 401) {
      throw new Error(
        "Token GitHub tidak valid atau sudah kedaluwarsa (HTTP 401)."
      );
    }
    if (res.status === 403) {
      throw new Error(
        errBody?.message ||
          "Akses GitHub ditolak (HTTP 403). Periksa permission token kamu."
      );
    }
    const detail =
      errBody?.errors?.[0]?.message || errBody?.message || `HTTP ${res.status}`;
    throw new Error(`Permintaan GitHub gagal: ${detail}`);
  }

  return (await res.json()) as T;
}

export async function testGithubToken(token: string): Promise<GithubUserInfo> {
  const user = await githubRequest<{
    login: string;
    name?: string | null;
    html_url: string;
  }>("/user", token);

  return {
    ok: true,
    login: user.login,
    name: user.name || user.login,
    htmlUrl: user.html_url,
  };
}

export async function createGithubRepo(params: {
  token: string;
  name: string;
  description?: string;
  isPrivate: boolean;
}): Promise<GithubCreatedRepo> {
  const cleanName = params.name.trim();
  if (!cleanName || !/^[A-Za-z0-9_.-]{1,100}$/.test(cleanName)) {
    throw new Error(
      "Nama repo hanya boleh huruf, angka, titik, dash (-), atau underscore (_)."
    );
  }

  const created = await githubRequest<{
    full_name: string;
    html_url: string;
    clone_url: string;
    private: boolean;
  }>("/user/repos", params.token, {
    method: "POST",
    body: JSON.stringify({
      name: cleanName,
      description: params.description?.trim().slice(0, 350) || undefined,
      private: params.isPrivate,
      auto_init: false,
    }),
  });

  return {
    fullName: created.full_name,
    htmlUrl: created.html_url,
    cloneUrl: created.clone_url,
    isPrivate: Boolean(created.private),
  };
}

export async function listGithubBranches(params: {
  token: string;
  repo: string;
}): Promise<string[]> {
  const normalized = normalizeGithubRepo(params.repo);
  if (!normalized) return [];
  const [owner, name] = normalized.split("/");

  const data = await githubRequest<Array<{ name: string }>>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/branches?per_page=30`,
    params.token
  );
  return Array.isArray(data) ? data.map((b) => b.name).filter(Boolean) : [];
}

export async function createGithubPullRequest(params: {
  token: string;
  repo: string;
  title: string;
  body: string;
  head: string;
  base: string;
}): Promise<GithubCreatedPr> {
  const normalized = normalizeGithubRepo(params.repo);
  if (!normalized) {
    throw new Error("Repo GitHub belum ditautkan pada proyek ini.");
  }
  const [owner, name] = normalized.split("/");

  const head = params.head.trim();
  const base = params.base.trim();
  if (!head || !base) {
    throw new Error("Branch asal (head) dan branch tujuan (base) wajib diisi.");
  }
  if (head === base) {
    throw new Error("Branch asal dan branch tujuan tidak boleh sama.");
  }

  const pr = await githubRequest<{
    number: number;
    html_url: string;
    title: string;
    state: string;
  }>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/pulls`,
    params.token,
    {
      method: "POST",
      body: JSON.stringify({
        title: params.title.trim().slice(0, 200),
        body: params.body.trim().slice(0, 60_000),
        head,
        base,
      }),
    }
  );

  return {
    number: pr.number,
    htmlUrl: pr.html_url,
    title: pr.title,
    state: pr.state,
  };
}

export interface BootstrapGitRepoResult {
  repo: {
    fullName: string;
    htmlUrl: string;
  };
  targetDir: string;
  fileCount: number;
  branchesPushed: string[];
  activeBranch: string;
  localStatus: LocalGitStatus;
}

const DEFAULT_GITIGNORE = [
  "node_modules/",
  ".next/",
  "next-env.d.ts",
  "*.tsbuildinfo",
  ".env",
  ".env*.local",
  "data/",
  "*.db",
  "*.db-wal",
  "*.db-shm",
  ".DS_Store",
  "",
].join("\n");

export async function bootstrapProjectGitRepo(params: {
  projectId: string;
  token: string;
  repoName?: string;
  description?: string;
  isPrivate?: boolean;
  workspacePath?: string;
}): Promise<BootstrapGitRepoResult> {
  const bundle = loadProjectBundle(params.projectId);
  if (!bundle) {
    throw new Error("Proyek tidak ditemukan.");
  }

  const cleanToken = params.token.trim();
  if (!cleanToken) {
    throw new Error(
      "GitHub Personal Access Token belum diatur. Tambahkan di halaman Settings."
    );
  }

  const ghUser = await testGithubToken(cleanToken);

  let fullName = bundle.project.githubRepo.trim();
  let htmlUrl = fullName ? `https://github.com/${fullName}` : "";

  if (!fullName) {
    const repoName =
      params.repoName?.trim() || slugifyFilename(bundle.project.title);
    const created = await createGithubRepo({
      token: cleanToken,
      name: repoName,
      description:
        params.description?.trim() || bundle.project.idea.slice(0, 200),
      isPrivate: params.isPrivate !== false,
    });
    fullName = created.fullName;
    htmlUrl = created.htmlUrl;
  }

  const repoSlug = fullName.split("/")[1] || slugifyFilename(bundle.project.title);
  const rawTarget =
    params.workspacePath?.trim() ||
    bundle.project.workspacePath.trim() ||
    path.resolve(process.cwd(), "..", repoSlug);

  const targetDir = validateWorkspacePath(rawTarget);
  if (!targetDir) {
    throw new Error("Path folder proyek lokal tidak valid.");
  }

  const db = getDb();
  db.update(projects)
    .set({
      githubRepo: fullName,
      workspacePath: targetDir,
      updatedAt: Date.now(),
    })
    .where(eq(projects.id, params.projectId))
    .run();

  const syncRes = syncProjectDocsToWorkspace(params.projectId, targetDir);

  const gitignorePath = path.join(/*turbopackIgnore: true*/ targetDir, ".gitignore");
  if (!fs.existsSync(/*turbopackIgnore: true*/ gitignorePath)) {
    fs.writeFileSync(/*turbopackIgnore: true*/ gitignorePath, DEFAULT_GITIGNORE, "utf8");
  }

  let isGitRepo = false;
  try {
    isGitRepo =
      runGit(targetDir, ["rev-parse", "--is-inside-work-tree"]) === "true";
  } catch {
    isGitRepo = false;
  }

  if (!isGitRepo) {
    runGit(targetDir, ["init", "-b", "main"]);
  }

  const remoteUrl = `https://github.com/${fullName}.git`;
  try {
    runGit(targetDir, ["remote", "get-url", "origin"]);
    runGit(targetDir, ["remote", "set-url", "origin", remoteUrl]);
  } catch {
    runGit(targetDir, ["remote", "add", "origin", remoteUrl]);
  }

  let hasAuthorName = false;
  let hasAuthorEmail = false;
  try {
    hasAuthorName = Boolean(runGit(targetDir, ["config", "user.name"]));
  } catch {
    hasAuthorName = false;
  }
  try {
    hasAuthorEmail = Boolean(runGit(targetDir, ["config", "user.email"]));
  } catch {
    hasAuthorEmail = false;
  }

  const authorArgs =
    hasAuthorName && hasAuthorEmail
      ? []
      : [
          "-c",
          `user.name=${ghUser.login}`,
          "-c",
          `user.email=${ghUser.login}@users.noreply.github.com`,
        ];

  runGit(targetDir, ["add", "-A"]);
  const dirtyOut = runGit(targetDir, ["status", "--porcelain"]);
  if (dirtyOut) {
    runGit(targetDir, [
      ...authorArgs,
      "commit",
      "-m",
      "chore: inisialisasi konteks proyek dari AI-Planner",
    ]);
  }

  let currentBranch = "main";
  try {
    currentBranch = runGit(targetDir, ["branch", "--show-current"]) || "main";
  } catch {
    currentBranch = "main";
  }

  const basicAuth = Buffer.from(`x-access-token:${cleanToken}`, "utf8").toString(
    "base64"
  );
  const authArgs = [
    "-c",
    `http.https://github.com/.extraheader=AUTHORIZATION: basic ${basicAuth}`,
  ];
  const sanitizeErr = (err: unknown): string => {
    const raw =
      err instanceof Error ? err.message : "Gagal melakukan git push ke GitHub.";
    return raw
      .replaceAll(basicAuth, "[REDACTED]")
      .replaceAll(cleanToken, "[REDACTED]")
      .slice(0, 400);
  };

  const branchesPushed: string[] = [];
  const pushBranch = (branchName: string) => {
    execFileSync("git", [...authArgs, "push", "-u", "origin", branchName], {
      cwd: targetDir,
      encoding: "utf8",
      timeout: 25_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    branchesPushed.push(branchName);
  };

  try {
    pushBranch(currentBranch);
    if (bundle.project.gitWorkflowMode !== "none") {
      if (currentBranch !== "dev") {
        runGit(targetDir, ["checkout", "-B", "dev"]);
        currentBranch = "dev";
        pushBranch("dev");
      }
    }
  } catch (err) {
    throw new Error(
      `Repo lokal & file konteks sudah dibuat di ${targetDir}, tetapi push ke GitHub gagal: ${sanitizeErr(err)}`
    );
  }

  return {
    repo: {
      fullName,
      htmlUrl,
    },
    targetDir,
    fileCount: syncRes.fileCount,
    branchesPushed,
    activeBranch: currentBranch,
    localStatus: getLocalGitStatus(targetDir),
  };
}
