import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, getOrCreateSettings } from "@/db";
import { projects } from "@/db/schema";
import {
  buildAgentKickoffPrompt,
  buildAgentsMd,
  buildTaskContextNote,
  buildTasksMarkdown,
  slugifyFilename,
} from "@/lib/export-builder";
import { loadProjectBundle } from "@/lib/project-loader";
import type { GitWorkflowMode } from "@/types/planner";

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

function normalizePathForCompare(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function isSameOrInsidePath(target: string, base: string): boolean {
  const normTarget = normalizePathForCompare(target);
  const normBase = normalizePathForCompare(base);
  return (
    normTarget === normBase || normTarget.startsWith(`${normBase}${path.sep}`)
  );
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
  const normResolved = normalizePathForCompare(resolved);
  const normRoot = normalizePathForCompare(path.parse(resolved).root);
  if (normResolved === normRoot) {
    throw new Error(
      "Folder target tidak boleh berupa root drive/filesystem."
    );
  }

  const homeDir = path.resolve(/*turbopackIgnore: true*/ os.homedir());
  if (normResolved === normalizePathForCompare(homeDir)) {
    throw new Error(
      "Folder target tidak boleh langsung mengarah ke direktori home pengguna."
    );
  }

  const repoRoot = path.resolve(/*turbopackIgnore: true*/ process.cwd());
  if (isSameOrInsidePath(resolved, repoRoot)) {
    throw new Error(
      "Folder target tidak boleh berada di dalam direktori repo atau data internal AI-Planner."
    );
  }

  const systemDirs =
    process.platform === "win32"
      ? [
          process.env.WINDIR || "C:\\Windows",
          process.env.ProgramFiles,
          process.env["ProgramFiles(x86)"],
          process.env.ProgramData,
        ].filter((d): d is string => Boolean(d))
      : ["/etc", "/usr", "/bin", "/sbin", "/System"];

  for (const sysDir of systemDirs) {
    if (isSameOrInsidePath(resolved, sysDir)) {
      throw new Error(
        "Folder target tidak boleh berada di dalam direktori sistem operasi."
      );
    }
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
    timeout: 15_000,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

export function syncProjectDocsToWorkspace(
  projectId: string,
  overridePath?: string
): {
  synced: true;
  targetDir: string;
  fileCount: number;
  files: string[];
} {
  const bundle = loadProjectBundle(projectId);
  if (!bundle) {
    throw new Error("Proyek tidak ditemukan.");
  }

  const rawPath = overridePath ?? bundle.project.workspacePath;
  const targetDir = validateWorkspacePath(rawPath);
  if (!targetDir) {
    throw new Error(
      "Folder proyek lokal belum diatur. Isi path folder proyek terlebih dahulu."
    );
  }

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
    const promptWithContext = `${task.antigravityPrompt}${buildTaskContextNote(
      task,
      contextExtras
    )}`;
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
      promptWithContext,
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

export function sanitizeGithubDescription(
  raw?: string
): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 350)
    .trim();
  return cleaned || undefined;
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
      description: sanitizeGithubDescription(params.description),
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

export interface BootstrapGitRepoResult {
  repo: {
    fullName: string;
    htmlUrl: string;
  };
  targetDir: string;
  fileCount: number;
  branchesPushed: string[];
  activeBranch: string;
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
  gitWorkflowMode?: GitWorkflowMode;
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

  const candidateRepoName = fullName
    ? fullName.split("/")[1] || slugifyFilename(bundle.project.title)
    : params.repoName?.trim() || slugifyFilename(bundle.project.title);
  const candidateSlug = slugifyFilename(candidateRepoName);
  const rawTarget =
    params.workspacePath?.trim() ||
    bundle.project.workspacePath.trim() ||
    path.resolve(/*turbopackIgnore: true*/ process.cwd(), "..", candidateSlug);

  // Validate target workspace path BEFORE creating a remote GitHub repo
  const targetDir = validateWorkspacePath(rawTarget);
  if (!targetDir) {
    throw new Error("Path folder proyek lokal tidak valid.");
  }

  // Refuse to overwrite an unrelated existing Git repository before creating anything remote
  if (fs.existsSync(/*turbopackIgnore: true*/ targetDir)) {
    let existingIsGit = false;
    try {
      existingIsGit =
        runGit(targetDir, ["rev-parse", "--is-inside-work-tree"]) === "true";
    } catch {
      existingIsGit = false;
    }
    if (existingIsGit) {
      let existingOrigin = "";
      try {
        existingOrigin = runGit(targetDir, ["remote", "get-url", "origin"]);
      } catch {
        existingOrigin = "";
      }
      if (existingOrigin) {
        let existingRepoNormalized = "";
        try {
          existingRepoNormalized = normalizeGithubRepo(existingOrigin);
        } catch {
          existingRepoNormalized = "";
        }
        const expectedFullName =
          fullName || `${ghUser.login}/${candidateRepoName}`;
        if (
          !existingRepoNormalized ||
          existingRepoNormalized.toLowerCase() !== expectedFullName.toLowerCase()
        ) {
          throw new Error(
            `Folder ${targetDir} sudah merupakan repo Git dengan remote berbeda (${existingOrigin}). Pilih folder baru atau kosong agar tidak menimpa repo lain.`
          );
        }
      }
    }
  }

  if (!fullName) {
    const created = await createGithubRepo({
      token: cleanToken,
      name: candidateRepoName,
      description: sanitizeGithubDescription(
        params.description?.trim() || bundle.project.idea
      ),
      isPrivate: params.isPrivate !== false,
    });
    fullName = created.fullName;
    htmlUrl = created.htmlUrl;
  }

  const effectiveWorkflowMode: GitWorkflowMode =
    params.gitWorkflowMode || bundle.project.gitWorkflowMode || "solo_dev";

  const db = getDb();
  db.update(projects)
    .set({
      githubRepo: fullName,
      workspacePath: targetDir,
      gitWorkflowMode: effectiveWorkflowMode,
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
    execFileSync("git", ["push", "-u", "origin", branchName], {
      cwd: targetDir,
      encoding: "utf8",
      timeout: 25_000,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        GIT_CONFIG_COUNT: "1",
        GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
        GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basicAuth}`,
      },
    });
    branchesPushed.push(branchName);
  };

  try {
    pushBranch(currentBranch);
    if (effectiveWorkflowMode !== "none") {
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
  };
}
