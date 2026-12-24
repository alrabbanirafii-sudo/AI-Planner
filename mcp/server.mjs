import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const DEFAULT_DB_PATH = path.join(REPO_ROOT, "data", "ai-planner.db");
const DB_PATH = process.env.AI_PLANNER_DB_PATH
  ? path.resolve(process.env.AI_PLANNER_DB_PATH)
  : DEFAULT_DB_PATH;

function openDatabase() {
  if (!fs.existsSync(DB_PATH)) {
    throw new Error(
      `Database AI-Planner tidak ditemukan di "${DB_PATH}". Jalankan aplikasi AI-Planner dulu atau set AI_PLANNER_DB_PATH.`
    );
  }
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  return db;
}

function safeJsonParse(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function slugifyFilename(name) {
  const slug = String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "ai-planner-project";
}

function resolveProject(db, projectIdOrName) {
  const query = String(projectIdOrName || "").trim();
  if (!query) return null;

  const exact = db
    .prepare("SELECT * FROM projects WHERE id = ? LIMIT 1")
    .get(query);
  if (exact) return exact;

  const all = db
    .prepare("SELECT * FROM projects ORDER BY updated_at DESC")
    .all();
  const lower = query.toLowerCase();
  const exactTitle = all.find((p) => p.title.toLowerCase() === lower);
  if (exactTitle) return exactTitle;

  return all.find((p) => p.title.toLowerCase().includes(lower)) || null;
}

function getLatestFlow(db, projectId) {
  return (
    db
      .prepare(
        "SELECT * FROM project_flows WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
      )
      .get(projectId) || null
  );
}

function getLatestDesignSpec(db, projectId) {
  return (
    db
      .prepare(
        "SELECT * FROM design_specs WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
      )
      .get(projectId) || null
  );
}

function getLatestPrd(db, projectId) {
  return (
    db
      .prepare(
        "SELECT * FROM prd_versions WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
      )
      .get(projectId) || null
  );
}

function getScreensWithLatest(db, projectId) {
  const screens = db
    .prepare(
      "SELECT * FROM design_screens WHERE project_id = ? ORDER BY order_index ASC"
    )
    .all(projectId);

  return screens.map((screen) => {
    const versions = db
      .prepare(
        "SELECT * FROM design_versions WHERE screen_id = ? ORDER BY version_number DESC"
      )
      .all(screen.id);
    return {
      ...screen,
      versions,
      latestVersion: versions[0] || null,
    };
  });
}

function buildTaskContextHints(task, latestFlow, latestDesignSpec, screens) {
  const hints = [];
  if (latestFlow && (task.phase_number <= 2 || task.recommended_tier === "reasoning")) {
    hints.push("Baca FLOW.md (User Flow, Peta Rute, dan ERD).");
  }
  const isUiTask =
    task.recommended_tier === "frontend" ||
    task.phase_number === 3 ||
    /ui|tampilan|halaman|komponen|layar|dashboard|form/i.test(task.title);
  if (isUiTask && latestDesignSpec) {
    hints.push("Baca DESIGN.md (inventaris layar, state matrix, dan delegasi/aturan visual agent).");
  }
  if (isUiTask && screens.length > 0) {
    const refs = screens.map((s) => {
      const safeSlug = slugifyFilename(s.slug || s.name || "screen");
      const v = s.latestVersion?.version_number || 1;
      return `designs/${safeSlug}-v${v}.html`;
    });
    hints.push(`Referensi prototipe visual: ${refs.join(", ")}`);
  }
  return hints;
}

function syncProjectProgressStatus(db, projectId) {
  const rows = db
    .prepare("SELECT status FROM tasks WHERE project_id = ?")
    .all(projectId);
  if (rows.length === 0) return null;

  const allDone = rows.every((r) => r.status === "done");
  const anyStarted = rows.some(
    (r) => r.status === "done" || r.status === "in_progress" || r.status === "failed"
  );
  const nextStatus = allDone ? "completed" : anyStarted ? "in_progress" : "planned";

  db.prepare("UPDATE projects SET status = ?, updated_at = ? WHERE id = ?").run(
    nextStatus,
    Date.now(),
    projectId
  );
  return nextStatus;
}

function buildAgentsMdContent({ project, latestPrd, latestFlow, latestDesignSpec, screens }) {
  const contextFiles = [
    `- \`PRD.md\`: Spesifikasi produk, kebutuhan, alur, skema data, dan batasan v1${
      latestPrd ? ` (Versi ${latestPrd.version_number})` : ""
    }.`,
  ];
  if (latestFlow) {
    contextFiles.push(
      `- \`FLOW.md\`: Diagram Mermaid User Flow, Database ERD, dan Peta Rute (v${latestFlow.version_number}).`
    );
  }
  if (latestDesignSpec) {
    contextFiles.push(
      `- \`DESIGN.md\`: UX & UI Brief (karakter produk, inventaris layar, state matrix, dan delegasi visual) atau Design System final buatan agent (v${latestDesignSpec.version_number}).`
    );
  }
  if (screens.length > 0) {
    contextFiles.push(
      `- \`designs/*.html\`: Referensi prototipe HTML interaktif (${screens
        .map((s) => s.name)
        .join(", ")}).`
    );
  }
  contextFiles.push(
    "- `TASKS.md` & `prompts/*.md`: Daftar task bertahap beserta kriteria selesai."
  );

  const gitMode = project.git_workflow_mode || "solo_dev";
  const hasRemote = Boolean(project.github_repo && String(project.github_repo).trim());
  const gitRules =
    gitMode === "feature_branch"
      ? [
          hasRemote
            ? "5. **Disiplin Git & Branching (Eksperimen Aman):** Dilarang ngoding langsung di `main`. Buat branch baru `feat/<kode-task>-<nama>` dari `dev` untuk setiap task atau fitur uji coba, commit setelah lulus lint/typecheck/build lalu langsung push ke remote (`git push -u origin <branch>`), merge ke `dev` & push `origin/dev` untuk testing, lalu merge/push ke `main` hanya jika sudah stabil dan disetujui user."
            : "5. **Disiplin Git & Branching (Eksperimen Aman):** Dilarang ngoding langsung di `main`. Buat branch baru `feat/<kode-task>-<nama>` dari `dev` untuk setiap task atau eksperimen, commit setelah lulus lint/typecheck/build, merge ke `dev` untuk testing, lalu merge ke `main` hanya jika sudah stabil.",
        ]
      : gitMode === "solo_dev"
      ? [
          hasRemote
            ? "5. **Disiplin Git & Branching (Solo `main + dev`):** Dilarang ngoding langsung di `main`. Kerjakan perubahan di branch `dev`, commit berkala dengan pesan jelas setelah lulus lint/typecheck/build lalu langsung push ke GitHub (`git push origin dev`) agar progres tercatat online, dan merge/push ke `main` hanya setelah dites dan disetujui user."
            : "5. **Disiplin Git & Branching (Solo `main + dev`):** Dilarang ngoding langsung di `main`. Kerjakan di branch `dev`, commit berkala setelah lulus lint/typecheck/build, lalu merge ke `main` setelah dites.",
        ]
      : [];

  return [
    `# AGENTS.md - Aturan Coding Agent untuk ${project.title}`,
    "",
    "## Konteks Proyek",
    `- **Nama Proyek:** ${project.title}`,
    `- **Ide Utama:** ${project.idea}`,
    `- **Stack Utama:** ${project.tech_stack_summary || "Lihat PRD.md bagian Tech Stack"}`,
    `- **Target Platform:** ${project.recommended_target || "Sesuai PRD.md"}`,
    `- **Git Workflow:** ${
      gitMode === "feature_branch"
        ? "Eksperimen Aman (main + dev + branch feat/per-task)"
        : gitMode === "none"
        ? "Bebas / Tidak diwajibkan"
        : "Solo (main + dev)"
    }`,
    ...(project.github_repo
      ? [`- **Repo GitHub:** https://github.com/${project.github_repo}`]
      : []),
    "",
    "## Sumber Kebenaran (Context Files)",
    ...contextFiles,
    "",
    "## Aturan Eksekusi Wajib",
    "1. **Ikuti Satu Sumber Kebenaran Persistensi:** Patuhi arsitektur penyimpanan yang tertulis di `PRD.md` & `FLOW.md`.",
    "2. **Rancang Visual via Skill Agent & Patuhi UX Brief (`DESIGN.md`):** Baca `DESIGN.md` untuk inventaris layar, hierarki informasi, micro-copy, dan state matrix. Jika `DESIGN.md` masih berupa UX Brief (belum mengunci token visual), rancang Design System orisinalmu sendiri (palet warna, tipografi, spacing, radius) menggunakan skill desain yang terpasang di workspace (misal `antislop`, `impeccable`, `ui-ux-pro-max`) sebelum menulis komponen UI; jika user sudah menyimpan Design System final di `DESIGN.md`, patuhi token tersebut. Untuk referensi `designs/*.html`, hapus Tailwind Play CDN & `window.alert()` saat konversi ke kode produksi.",
    "3. **Kerjakan Task Secara Atomik:** Fokus pada 1 kode task per sesi, penuhi semua Acceptance Criteria, dan tangani empty/loading/error state.",
    "4. **Verifikasi Sebelum Selesai:** Selalu jalankan build/typecheck/lint setelah perubahan.",
    ...gitRules,
    "",
  ].join("\n");
}

function buildTasksMarkdownContent(project, tasks, latestFlow, latestDesignSpec, screens) {
  if (tasks.length === 0) {
    return `# Task Benchmark: ${project.title}\n\nBelum ada daftar task yang digenerate.\n`;
  }

  const lines = [
    `# Task Benchmark: ${project.title}`,
    "",
    `- Stack: ${project.tech_stack_summary || "Sesuai PRD"}`,
    `- Total Task: ${tasks.length}`,
    `- Selesai: ${tasks.filter((t) => t.status === "done").length}`,
    "",
  ];

  let currentPhase = -1;
  for (const task of tasks) {
    if (task.phase_number !== currentPhase) {
      currentPhase = task.phase_number;
      lines.push(`## Fase ${task.phase_number}: ${task.phase_title}`, "");
    }
    const mark = task.status === "done" ? "x" : task.status === "failed" ? "!" : " ";
    const rec = safeJsonParse(task.recommended_models_json, {});
    const acList = safeJsonParse(task.acceptance_criteria_json, []);
    const hints = buildTaskContextHints(task, latestFlow, latestDesignSpec, screens);

    lines.push(
      `### [${mark}] ${task.code}: ${task.title}`,
      "",
      `- **Kompleksitas:** ${String(task.complexity || "medium").toUpperCase()}`,
      `- **Rekomendasi Model:** ${rec.antigravityLabel || task.recommended_tier} (${
        Array.isArray(rec.recommendedModels) ? rec.recommendedModels.join(", ") : "-"
      })`,
      `- **Alasan Pemilihan Model:** ${rec.reason || "-"}`,
      "",
      task.description,
      ""
    );

    if (acList.length > 0) {
      lines.push("**Acceptance Criteria:**");
      for (const ac of acList) {
        lines.push(`- ${ac}`);
      }
      lines.push("");
    }

    const promptText =
      hints.length > 0
        ? `${task.antigravity_prompt}\n\nKonteks File Referensi:\n${hints
            .map((h) => `- ${h}`)
            .join("\n")}`
        : task.antigravity_prompt;

    lines.push("**Prompt Siap Paste:**", "```text", promptText, "```", "");
  }

  return lines.join("\n");
}

function buildKickoffMarkdownContent({
  project,
  latestPrd,
  tasks,
  latestFlow,
  latestDesignSpec,
  screens,
}) {
  const firstPending = tasks.find((t) => t.status !== "done") || tasks[0];
  const phases = Array.from(
    new Map(tasks.map((t) => [t.phase_number, t.phase_title])).entries()
  );

  const extraSteps = [];
  if (latestFlow) {
    extraSteps.push(
      "   - Baca `FLOW.md` untuk memahami peta rute halaman, diagram alur, dan relasi entitas (ERD)."
    );
  }
  if (latestDesignSpec) {
    extraSteps.push(
      "   - Baca `DESIGN.md` untuk memahami UX Brief (inventaris layar, hierarki informasi, state matrix) dan cek apakah visual tokens didelegasikan ke skill desainmu atau sudah dikunci oleh user."
    );
  }
  if (screens.length > 0) {
    extraSteps.push(
      `   - Cek folder \`designs/\` (${screens
        .map((s) => s.slug || s.name)
        .join(", ")}) sebagai acuan visual layar.`
    );
  }
  const gitMode = project.git_workflow_mode || "solo_dev";
  if (gitMode !== "none") {
    extraSteps.push(
      `   - Pastikan Git siap (\`git init\`, \`.gitignore\`, branch \`dev\` dari \`main\`${
        project.github_repo
          ? `, remote \`origin\` ke \`https://github.com/${project.github_repo}.git\``
          : ""
      }).`
    );
  }

  return [
    `[Langkah 0 - Prompt Onboarding Workspace: ${project.title}]`,
    "",
    `Kamu akan membantu membangun aplikasi "${project.title}" secara bertahap menggunakan dokumen konteks di folder proyek ini.`,
    "",
    "Tugas Onboarding (lakukan sekarang sebelum mulai ngoding fitur):",
    "1. Cek apakah folder workspace saat ini sudah memiliki package.json atau masih folder kosong.",
    "2. Baca AGENTS.md dan PRD.md untuk memahami aturan proyek, tujuan produk, arsitektur, dan skema data.",
    ...extraSteps,
    "3. Baca TASKS.md untuk melihat pembagian fase, urutan task, dan kriteria selesai.",
    `4. Ringkas pemahamanmu dan cek kesiapan eksekusi task berikutnya${
      firstPending ? ` (${firstPending.code}: ${firstPending.title})` : ""
    }.`,
    "",
    `Ringkasan Proyek: ${project.idea}`,
    `Stack: ${project.tech_stack_summary || "Lihat PRD.md"}`,
    `PRD Aktif: ${latestPrd ? `Versi ${latestPrd.version_number}` : "Belum dibuat"}`,
    phases.length > 0
      ? `\nDaftar Fase:\n${phases.map(([n, t]) => `- Fase ${n}: ${t}`).join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function textResult(data) {
  return {
    content: [
      {
        type: "text",
        text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorResult(message) {
  return {
    isError: true,
    content: [{ type: "text", text: message }],
  };
}

const server = new McpServer({
  name: "ai-planner-mcp",
  version: "0.1.0",
});

server.registerTool(
  "list_projects",
  {
    description:
      "Daftar semua proyek di AI-Planner beserta status progres, stack, jumlah versi PRD, App Flow, Design Spec, layar desain, dan progres task.",
    inputSchema: {
      query: z
        .string()
        .optional()
        .describe("Opsional: kata kunci filter judul atau ide proyek"),
    },
  },
  async ({ query }) => {
    const db = openDatabase();
    try {
      const q = (query || "").trim().toLowerCase();
      const rows = db
        .prepare("SELECT * FROM projects ORDER BY updated_at DESC")
        .all()
        .filter(
          (p) =>
            !q ||
            p.title.toLowerCase().includes(q) ||
            p.idea.toLowerCase().includes(q)
        );

      const countByProject = (sqlStr) => {
        const map = new Map();
        for (const r of db.prepare(sqlStr).all()) {
          map.set(r.project_id, r.c || 0);
        }
        return map;
      };
      const prdMap = countByProject(
        "SELECT project_id, count(*) as c FROM prd_versions GROUP BY project_id"
      );
      const flowMap = countByProject(
        "SELECT project_id, count(*) as c FROM project_flows GROUP BY project_id"
      );
      const specMap = countByProject(
        "SELECT project_id, count(*) as c FROM design_specs GROUP BY project_id"
      );
      const screenMap = countByProject(
        "SELECT project_id, count(*) as c FROM design_screens GROUP BY project_id"
      );
      const taskMap = new Map();
      for (const r of db
        .prepare(
          "SELECT project_id, count(*) as total, coalesce(sum(case when status = 'done' then 1 else 0 end), 0) as done FROM tasks GROUP BY project_id"
        )
        .all()) {
        taskMap.set(r.project_id, { total: r.total || 0, done: r.done || 0 });
      }

      const list = rows.map((p) => {
        const taskStats = taskMap.get(p.id) || { total: 0, done: 0 };

        return {
          id: p.id,
          title: p.title,
          status: p.status,
          techStackSummary: p.tech_stack_summary,
          recommendedTarget: p.recommended_target,
          counts: {
            prdVersions: prdMap.get(p.id) || 0,
            flows: flowMap.get(p.id) || 0,
            designSpecs: specMap.get(p.id) || 0,
            designScreens: screenMap.get(p.id) || 0,
            totalTasks: taskStats.total,
            doneTasks: taskStats.done,
          },
          updatedAt: p.updated_at,
        };
      });

      return textResult({ total: list.length, projects: list });
    } finally {
      db.close();
    }
  }
);

server.registerTool(
  "get_project_context",
  {
    description:
      "Mengambil konteks lengkap proyek AI-Planner (PRD aktif, FLOW.md Mermaid, DESIGN.md, daftar layar desain, dan ringkasan task) tanpa perlu export ZIP manual.",
    inputSchema: {
      project: z
        .string()
        .describe("ID proyek (UUID) atau sebagian judul proyek"),
      includeHtml: z
        .boolean()
        .optional()
        .describe("Sertakan kode HTML penuh tiap layar desain (default false)"),
    },
  },
  async ({ project, includeHtml }) => {
    const db = openDatabase();
    try {
      const proj = resolveProject(db, project);
      if (!proj) {
        return errorResult(`Proyek "${project}" tidak ditemukan di AI-Planner.`);
      }

      const latestPrd = getLatestPrd(db, proj.id);
      const latestFlow = getLatestFlow(db, proj.id);
      const latestDesignSpec = getLatestDesignSpec(db, proj.id);
      const screens = getScreensWithLatest(db, proj.id);
      const tasks = db
        .prepare(
          "SELECT id, phase_number, phase_title, code, title, complexity, recommended_tier, status FROM tasks WHERE project_id = ? ORDER BY phase_number ASC, order_index ASC"
        )
        .all(proj.id);

      return textResult({
        project: {
          id: proj.id,
          title: proj.title,
          idea: proj.idea,
          status: proj.status,
          techStackSummary: proj.tech_stack_summary,
          recommendedTarget: proj.recommended_target,
        },
        prd: latestPrd
          ? {
              versionNumber: latestPrd.version_number,
              summary: latestPrd.summary,
              markdown: latestPrd.markdown,
            }
          : null,
        flow: latestFlow
          ? {
              versionNumber: latestFlow.version_number,
              prdVersionNumber: latestFlow.prd_version_number,
              summary: latestFlow.summary,
              markdown: latestFlow.markdown,
            }
          : null,
        designSpec: latestDesignSpec
          ? {
              versionNumber: latestDesignSpec.version_number,
              prdVersionNumber: latestDesignSpec.prd_version_number,
              stylePreset: latestDesignSpec.style_preset,
              summary: latestDesignSpec.summary,
              markdown: latestDesignSpec.markdown,
              externalPrompt: latestDesignSpec.external_prompt,
            }
          : null,
        designs: screens.map((s) => ({
          id: s.id,
          name: s.name,
          slug: s.slug,
          device: s.device,
          latestVersionNumber: s.latestVersion?.version_number || 0,
          summary: s.latestVersion?.summary || "",
          ...(includeHtml && s.latestVersion ? { html: s.latestVersion.html } : {}),
        })),
        tasks: tasks.map((t) => ({
          id: t.id,
          phaseNumber: t.phase_number,
          phaseTitle: t.phase_title,
          code: t.code,
          title: t.title,
          complexity: t.complexity,
          recommendedTier: t.recommended_tier,
          status: t.status,
        })),
      });
    } finally {
      db.close();
    }
  }
);

server.registerTool(
  "get_next_task",
  {
    description:
      "Mengambil task berikutnya yang perlu dikerjakan (atau task dengan kode spesifik seperti T-01), lengkap dengan prompt siap eksekusi, acceptance criteria, rekomendasi model, dan referensi FLOW/DESIGN.",
    inputSchema: {
      project: z.string().describe("ID proyek (UUID) atau sebagian judul proyek"),
      taskCode: z
        .string()
        .optional()
        .describe("Opsional: kode task spesifik misal T-02. Jika kosong, ambil task aktif/berikutnya."),
    },
  },
  async ({ project, taskCode }) => {
    const db = openDatabase();
    try {
      const proj = resolveProject(db, project);
      if (!proj) {
        return errorResult(`Proyek "${project}" tidak ditemukan.`);
      }

      const tasks = db
        .prepare(
          "SELECT * FROM tasks WHERE project_id = ? ORDER BY phase_number ASC, order_index ASC"
        )
        .all(proj.id);

      if (tasks.length === 0) {
        return errorResult(
          `Proyek "${proj.title}" belum memiliki Task Benchmark. Generate task dulu di AI-Planner.`
        );
      }

      let target = null;
      if (taskCode?.trim()) {
        const needle = taskCode.trim().toLowerCase();
        target = tasks.find(
          (t) => t.code.toLowerCase() === needle || t.id === taskCode.trim()
        );
        if (!target) {
          return errorResult(
            `Task "${taskCode}" tidak ditemukan di proyek "${proj.title}".`
          );
        }
      } else {
        target =
          tasks.find((t) => t.status === "in_progress") ||
          tasks.find((t) => t.status === "todo") ||
          tasks[0];
      }

      const latestFlow = getLatestFlow(db, proj.id);
      const latestDesignSpec = getLatestDesignSpec(db, proj.id);
      const screens = getScreensWithLatest(db, proj.id);
      const rec = safeJsonParse(target.recommended_models_json, {});
      const acceptanceCriteria = safeJsonParse(
        target.acceptance_criteria_json,
        []
      );
      const contextHints = buildTaskContextHints(
        target,
        latestFlow,
        latestDesignSpec,
        screens
      );

      return textResult({
        projectTitle: proj.title,
        progress: {
          done: tasks.filter((t) => t.status === "done").length,
          total: tasks.length,
        },
        task: {
          id: target.id,
          code: target.code,
          phaseNumber: target.phase_number,
          phaseTitle: target.phase_title,
          title: target.title,
          description: target.description,
          status: target.status,
          complexity: target.complexity,
          recommendedTier: target.recommended_tier,
          recommendation: rec,
          acceptanceCriteria,
          notes: target.notes,
          antigravityPrompt: target.antigravity_prompt,
          contextHints,
          ...(proj.git_workflow_mode === "feature_branch"
            ? {
                suggestedBranch: `feat/${[
                  slugifyFilename(target.code),
                  slugifyFilename(target.title).slice(0, 32).replace(/-+$/g, ""),
                ]
                  .filter(Boolean)
                  .join("-")}`,
              }
            : {}),
        },
      });
    } finally {
      db.close();
    }
  }
);

server.registerTool(
  "update_task_status",
  {
    description:
      "Memperbarui status task (todo | in_progress | done | failed) dan catatan di AI-Planner setelah selesai dikerjakan di workspace, lalu menyinkronkan status proyek.",
    inputSchema: {
      project: z.string().describe("ID proyek (UUID) atau sebagian judul proyek"),
      task: z.string().describe("Kode task (misal T-01) atau ID task"),
      status: z.enum(["todo", "in_progress", "done", "failed"]),
      notes: z.string().optional().describe("Opsional: ringkasan perubahan/verifikasi"),
    },
  },
  async ({ project, task, status, notes }) => {
    const db = openDatabase();
    try {
      const proj = resolveProject(db, project);
      if (!proj) {
        return errorResult(`Proyek "${project}" tidak ditemukan.`);
      }

      const needle = task.trim().toLowerCase();
      const tasks = db
        .prepare("SELECT * FROM tasks WHERE project_id = ?")
        .all(proj.id);
      const target = tasks.find(
        (t) => t.code.toLowerCase() === needle || t.id === task.trim()
      );

      if (!target) {
        return errorResult(
          `Task "${task}" tidak ditemukan di proyek "${proj.title}".`
        );
      }

      const nextNotes =
        typeof notes === "string" ? notes.slice(0, 4000) : target.notes;
      db.prepare(
        "UPDATE tasks SET status = ?, notes = ?, updated_at = ? WHERE id = ?"
      ).run(status, nextNotes, Date.now(), target.id);

      const projectStatus = syncProjectProgressStatus(db, proj.id);

      return textResult({
        updated: true,
        projectTitle: proj.title,
        projectStatus,
        task: {
          id: target.id,
          code: target.code,
          title: target.title,
          status,
          notes: nextNotes,
        },
      });
    } finally {
      db.close();
    }
  }
);

server.registerTool(
  "get_design_screen",
  {
    description:
      "Mengambil kode HTML prototipe dan spesifikasi layar desain tertentu dari tab Desain AI-Planner.",
    inputSchema: {
      project: z.string().describe("ID proyek (UUID) atau sebagian judul proyek"),
      screen: z
        .string()
        .optional()
        .describe("Nama atau slug layar (misal Beranda). Kosongkan untuk layar pertama."),
      version: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Nomor versi layar (default versi terbaru)"),
    },
  },
  async ({ project, screen, version }) => {
    const db = openDatabase();
    try {
      const proj = resolveProject(db, project);
      if (!proj) {
        return errorResult(`Proyek "${project}" tidak ditemukan.`);
      }

      const screens = getScreensWithLatest(db, proj.id);
      if (screens.length === 0) {
        return errorResult(`Proyek "${proj.title}" belum memiliki layar desain.`);
      }

      const needle = (screen || "").trim().toLowerCase();
      const targetScreen = needle
        ? screens.find(
            (s) =>
              s.id === screen?.trim() ||
              s.slug.toLowerCase() === needle ||
              s.name.toLowerCase().includes(needle)
          )
        : screens[0];

      if (!targetScreen) {
        return errorResult(`Layar "${screen}" tidak ditemukan.`);
      }

      const targetVer = version
        ? targetScreen.versions.find((v) => v.version_number === version)
        : targetScreen.latestVersion;

      if (!targetVer) {
        return errorResult(`Versi desain yang diminta tidak tersedia.`);
      }

      return textResult({
        projectTitle: proj.title,
        screen: {
          id: targetScreen.id,
          name: targetScreen.name,
          slug: targetScreen.slug,
          device: targetScreen.device,
          stylePreset: targetScreen.style_preset,
          versionNumber: targetVer.version_number,
          summary: targetVer.summary,
          html: targetVer.html,
        },
        conversionNotes:
          "Saat mengonversi prototipe HTML ini ke komponen React/Next.js produksi, hapus tag Tailwind Play CDN dan ganti inline onclick/window.alert() menjadi state/handler React yang bersih.",
      });
    } finally {
      db.close();
    }
  }
);

server.registerTool(
  "export_workspace_files",
  {
    description:
      "Menulis seluruh file konteks AI-Planner (AGENTS.md, PRD.md, FLOW.md, DESIGN.md, TASKS.md, ANTIGRAVITY_START_PROMPT.md, prompts/, designs/) langsung ke folder workspace proyek target.",
    inputSchema: {
      project: z.string().describe("ID proyek (UUID) atau sebagian judul proyek"),
      targetDir: z
        .string()
        .describe("Path absolut direktori workspace proyek tujuan"),
    },
  },
  async ({ project, targetDir }) => {
    const trimmedTarget = String(targetDir || "").trim();
    if (!trimmedTarget || !path.isAbsolute(trimmedTarget)) {
      return errorResult(
        `Folder target "${trimmedTarget}" harus berupa path absolut.`
      );
    }

    const normPath = (p) => {
      const r = path.resolve(p);
      return process.platform === "win32" ? r.toLowerCase() : r;
    };
    const isSameOrInside = (target, base) => {
      const nt = normPath(target);
      const nb = normPath(base);
      return nt === nb || nt.startsWith(`${nb}${path.sep}`);
    };

    const resolvedDir = path.resolve(trimmedTarget);
    const normResolved = normPath(resolvedDir);
    const normRoot = normPath(path.parse(resolvedDir).root);
    const homeDir = path.resolve(os.homedir());
    const systemDirs =
      process.platform === "win32"
        ? [
            process.env.WINDIR || "C:\\Windows",
            process.env.ProgramFiles,
            process.env["ProgramFiles(x86)"],
            process.env.ProgramData,
          ].filter(Boolean)
        : ["/etc", "/usr", "/bin", "/sbin", "/System"];

    if (
      normResolved === normRoot ||
      normResolved === normPath(homeDir) ||
      isSameOrInside(resolvedDir, REPO_ROOT) ||
      systemDirs.some((d) => isSameOrInside(resolvedDir, d)) ||
      resolvedDir.split(path.sep).some((s) => s.toLowerCase() === ".git")
    ) {
      return errorResult(
        `Folder target "${resolvedDir}" tidak diizinkan (menulis ke root drive, home dir, direktori sistem, .git, atau repo/data internal AI-Planner dilarang).`
      );
    }

    const db = openDatabase();
    try {
      const proj = resolveProject(db, project);
      if (!proj) {
        return errorResult(`Proyek "${project}" tidak ditemukan.`);
      }

      const latestPrd = getLatestPrd(db, proj.id);
      const latestFlow = getLatestFlow(db, proj.id);
      const latestDesignSpec = getLatestDesignSpec(db, proj.id);
      const screens = getScreensWithLatest(db, proj.id);
      const tasks = db
        .prepare(
          "SELECT * FROM tasks WHERE project_id = ? ORDER BY phase_number ASC, order_index ASC"
        )
        .all(proj.id);

      fs.mkdirSync(resolvedDir, { recursive: true });
      const writtenFiles = [];

      const writeDoc = (relPath, content) => {
        const fullPath = path.join(resolvedDir, relPath);
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        fs.writeFileSync(fullPath, content, "utf8");
        writtenFiles.push(relPath);
      };

      writeDoc(
        "PRD.md",
        latestPrd?.markdown ||
          `# PRD: ${proj.title}\n\nIde awal:\n${proj.idea}\n`
      );
      writeDoc(
        "AGENTS.md",
        buildAgentsMdContent({
          project: proj,
          latestPrd,
          latestFlow,
          latestDesignSpec,
          screens,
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
        buildTasksMarkdownContent(
          proj,
          tasks,
          latestFlow,
          latestDesignSpec,
          screens
        )
      );
      writeDoc(
        "ANTIGRAVITY_START_PROMPT.md",
        buildKickoffMarkdownContent({
          project: proj,
          latestPrd,
          tasks,
          latestFlow,
          latestDesignSpec,
          screens,
        })
      );

      for (const task of tasks) {
        const safeCode = slugifyFilename(task.code).toUpperCase();
        const hints = buildTaskContextHints(
          task,
          latestFlow,
          latestDesignSpec,
          screens
        );
        const promptText =
          hints.length > 0
            ? `${task.antigravity_prompt}\n\nKonteks File Referensi:\n${hints
                .map((h) => `- ${h}`)
                .join("\n")}`
            : task.antigravity_prompt;
        const promptDoc = [
          `# ${task.code}: ${task.title}`,
          "",
          `- Fase: Fase ${task.phase_number} (${task.phase_title})`,
          "",
          "## Prompt Siap Paste",
          "",
          "```text",
          promptText,
          "```",
          "",
        ].join("\n");
        writeDoc(path.join("prompts", `${safeCode}.md`), promptDoc);
      }

      for (const screen of screens) {
        if (screen.latestVersion) {
          const safeSlug = slugifyFilename(screen.slug || screen.name || "screen");
          writeDoc(
            path.join(
              "designs",
              `${safeSlug}-v${screen.latestVersion.version_number}.html`
            ),
            screen.latestVersion.html
          );
        }
      }

      return textResult({
        exported: true,
        projectTitle: proj.title,
        targetDir: resolvedDir,
        fileCount: writtenFiles.length,
        files: writtenFiles,
      });
    } finally {
      db.close();
    }
  }
);

server.registerTool(
  "save_design_spec",
  {
    description:
      "Menyimpan balik dokumen DESIGN.md final buatan coding agent (misal hasil skill antislop/impeccable/ui-ux-pro-max) sebagai versi baru di database AI-Planner agar tersimpan di riwayat proyek dan ikut terbawa saat ekspor Blueprint.",
    inputSchema: {
      project: z.string().describe("ID proyek (UUID) atau sebagian judul proyek"),
      markdown: z
        .string()
        .min(40)
        .max(100000)
        .describe("Isi lengkap dokumen DESIGN.md final dalam format Markdown"),
      summary: z
        .string()
        .max(300)
        .optional()
        .describe("Ringkasan singkat 1 kalimat Design System ini"),
      stylePreset: z
        .enum(["auto", "clean", "dark", "editorial"])
        .optional()
        .describe("Preset gaya (opsional, default auto)"),
      externalPrompt: z
        .string()
        .max(20000)
        .optional()
        .describe("Prompt referensi opsional"),
    },
  },
  async ({ project, markdown, summary, stylePreset, externalPrompt }) => {
    const cleanMarkdown = markdown.trim();
    if (cleanMarkdown.length < 40) {
      return errorResult("Isi markdown DESIGN.md minimal 40 karakter.");
    }

    const db = openDatabase();
    try {
      const proj = resolveProject(db, project);
      if (!proj) {
        return errorResult(`Proyek "${project}" tidak ditemukan.`);
      }

      const latestPrd = getLatestPrd(db, proj.id);
      const latestSpec = getLatestDesignSpec(db, proj.id);
      const prdVersionNumber = latestPrd?.version_number || 0;
      const versionNumber = latestSpec ? latestSpec.version_number + 1 : 1;
      const resolvedPreset = stylePreset || "auto";
      const resolvedSummary =
        summary?.trim() ||
        `DESIGN.md final disimpan oleh coding agent (v${versionNumber})`;
      const resolvedPrompt =
        externalPrompt?.trim() ||
        `Gunakan Design System final di DESIGN.md (v${versionNumber}) untuk membangun UI proyek "${proj.title}".`;
      const now = Date.now();

      db.prepare(
        `INSERT INTO design_specs (
          id, project_id, prd_version_number, version_number, style_preset, summary, markdown, external_prompt, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        proj.id,
        prdVersionNumber,
        versionNumber,
        resolvedPreset,
        resolvedSummary,
        cleanMarkdown,
        resolvedPrompt,
        now
      );

      db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(
        now,
        proj.id
      );

      return textResult({
        saved: true,
        projectId: proj.id,
        projectTitle: proj.title,
        versionNumber,
        prdVersionNumber,
        summary: resolvedSummary,
      });
    } finally {
      db.close();
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[ai-planner-mcp] Fatal error:", err);
  process.exit(1);
});
