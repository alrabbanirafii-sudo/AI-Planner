import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { prdVersions, projects, tasks } from "@/db/schema";
import {
  callLlmJson,
  callLlmTextWithMeta,
  LlmError,
  type LlmConfig,
} from "@/lib/llm";
import {
  buildTaskEnrichUserPrompt,
  buildTaskPlanUserPrompt,
  type GeneratedTaskItem,
  TASK_ENRICH_SYSTEM_PROMPT,
  TASK_PLAN_SYSTEM_PROMPT,
} from "@/lib/prompts";
import { safeJsonParse } from "@/lib/serializers";
import type { ProgressReporter } from "@/lib/sse-server";
import type { ModelRecommendationDetail } from "@/types/planner";

export interface Stage1TaskPlanResult {
  summary: string;
  tasks: GeneratedTaskItem[];
}

export async function generateTaskPlanStage1(params: {
  config: LlmConfig;
  projectTitle: string;
  techStackSummary: string;
  prdMarkdown: string;
  preferredAgent: string;
  reportProgress?: ProgressReporter;
  signal?: AbortSignal;
}): Promise<Stage1TaskPlanResult> {
  const report = params.reportProgress ?? (() => {});
  report({
    step: 1,
    total: 3,
    label: "Menyusun struktur fase & prioritas Task Benchmark...",
  });

  const out = await callLlmJson<{
    summary?: string;
    tasks?: GeneratedTaskItem[];
  }>({
    config: params.config,
    systemPrompt: TASK_PLAN_SYSTEM_PROMPT,
    userPrompt: buildTaskPlanUserPrompt({
      projectTitle: params.projectTitle,
      techStackSummary: params.techStackSummary,
      prdMarkdown: params.prdMarkdown,
      preferredAgent: params.preferredAgent,
    }),
    temperature: 0.3,
    maxTokens: 10240,
    thinkingLevel: "low",
    signal: params.signal,
  });

  if (!Array.isArray(out.tasks) || out.tasks.length === 0) {
    throw new LlmError(
      "AI tidak mengembalikan daftar task. Silakan coba lagi.",
      502
    );
  }

  report({
    step: 2,
    total: 3,
    label: `Menyiapkan ${out.tasks.length} task & rekomendasi model...`,
  });

  const stage1Tasks = out.tasks.map((t) => ({
    ...t,
    antigravityPrompt: "",
    promptEnriched: false,
  }));

  return {
    summary: out.summary?.trim() || "Rencana eksekusi bertahap siap.",
    tasks: stage1Tasks,
  };
}

export function extractRelevantPrdExcerpt(prdMarkdown: string): string {
  // Prioritize technical sections so prompt enrichment stays concise and accurate
  const parts = prdMarkdown.split(/\n---\n/);
  if (parts.length <= 2) {
    return prdMarkdown.slice(0, 7500);
  }

  const prioritized = parts.filter((section) =>
    /##\s*(?:1\.|3\.|4\.|5\.|6\.|7\.|overview|core features|user flow|architecture|database|tech stack)/i.test(
      section
    )
  );
  const combined = (prioritized.length > 0 ? prioritized : parts).join("\n\n");
  return combined.slice(0, 7500);
}

function normalizeTaskCode(code: string): string {
  const cleaned = code.toUpperCase().trim().replace(/[^A-Z0-9]/g, "");
  const m = cleaned.match(/^T0*(\d+)$/);
  if (m) return `T-${Number(m[1])}`;
  return cleaned;
}

export function parseTaskPromptBlocks(rawText: string): Map<string, string> {
  const map = new Map<string, string>();
  const matches = Array.from(
    rawText.matchAll(/<<<PROMPT:\s*([^>\r\n]+?)\s*>>>/gi)
  );

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const startIdx = (match.index ?? 0) + match[0].length;
    const nextStart =
      i + 1 < matches.length ? (matches[i + 1].index ?? rawText.length) : rawText.length;

    let body = rawText.slice(startIdx, nextStart);
    const endMarkerIdx = body.search(/<{2,3}\s*END_PROMPT\s*>{1,3}/i);
    if (endMarkerIdx !== -1) {
      body = body.slice(0, endMarkerIdx);
    }

    const cleanedPrompt = body
      .trim()
      .replace(/^```(?:text|markdown)?\s*\r?\n/i, "")
      .replace(/\r?\n```\s*$/i, "")
      .replace(/\s*<{2,3}\s*END_PROMPT\s*>*\s*$/gi, "")
      .trim();

    if (cleanedPrompt.length > 30) {
      map.set(normalizeTaskCode(match[1]), cleanedPrompt);
    }
  }

  return map;
}

async function generatePromptsForTaskBatch(params: {
  config: LlmConfig;
  projectTitle: string;
  techStackSummary: string;
  preferredAgent: string;
  prdExcerpt: string;
  phaseTitle: string;
  batchTasks: Array<{
    id: string;
    code: string;
    title: string;
    description: string;
    acceptanceCriteria: string[];
    recommendedModelsJson: string;
  }>;
  signal?: AbortSignal;
}): Promise<number> {
  const res = await callLlmTextWithMeta({
    config: params.config,
    systemPrompt: TASK_ENRICH_SYSTEM_PROMPT,
    userPrompt: buildTaskEnrichUserPrompt({
      projectTitle: params.projectTitle,
      techStackSummary: params.techStackSummary,
      preferredAgent: params.preferredAgent,
      prdExcerpt: params.prdExcerpt,
      phaseTitle: params.phaseTitle,
      tasks: params.batchTasks.map((t) => ({
        code: t.code,
        title: t.title,
        description: t.description,
        acceptanceCriteria: t.acceptanceCriteria,
      })),
    }),
    jsonMode: false,
    temperature: 0.3,
    maxTokens: 8192,
    thinkingLevel: "low",
    signal: params.signal,
  });

  const promptMap = parseTaskPromptBlocks(res.text);
  const db = getDb();
  const now = Date.now();
  let updatedCount = 0;

  db.transaction((tx) => {
    for (const task of params.batchTasks) {
      const enrichedPrompt = promptMap.get(normalizeTaskCode(task.code));
      if (!enrichedPrompt) continue;

      const rec = safeJsonParse<Partial<ModelRecommendationDetail>>(
        task.recommendedModelsJson,
        {}
      );
      const nextRecJson = JSON.stringify({
        ...rec,
        promptEnriched: true,
      });

      tx.update(tasks)
        .set({
          antigravityPrompt: enrichedPrompt,
          recommendedModelsJson: nextRecJson,
          updatedAt: now,
        })
        .where(eq(tasks.id, task.id))
        .run();
      updatedCount += 1;
    }
  });

  return updatedCount;
}

export async function enrichProjectTasksStage2(params: {
  config: LlmConfig;
  projectId: string;
  preferredAgent: string;
  force?: boolean;
  reportProgress?: ProgressReporter;
  signal?: AbortSignal;
}): Promise<{ enrichedCount: number; totalTarget: number }> {
  const db = getDb();
  const project = db
    .select()
    .from(projects)
    .where(eq(projects.id, params.projectId))
    .get();

  if (!project) {
    throw new LlmError("Proyek tidak ditemukan.", 404);
  }

  const latestPrd = db
    .select()
    .from(prdVersions)
    .where(eq(prdVersions.projectId, params.projectId))
    .orderBy(desc(prdVersions.versionNumber))
    .get();

  const allTaskRows = db
    .select()
    .from(tasks)
    .where(eq(tasks.projectId, params.projectId))
    .orderBy(asc(tasks.phaseNumber), asc(tasks.orderIndex))
    .all();

  const targets = allTaskRows.filter((row) => {
    if (params.force) return true;
    const rec = safeJsonParse<Partial<ModelRecommendationDetail>>(
      row.recommendedModelsJson,
      {}
    );
    return rec.promptEnriched === false;
  });

  if (targets.length === 0) {
    return { enrichedCount: 0, totalTarget: 0 };
  }

  const prdExcerpt = extractRelevantPrdExcerpt(
    latestPrd?.markdown || `Ide proyek: ${project.idea}`
  );

  // Batch into at most 2 parallel calls to preserve free-tier quota while staying fast
  const mid = Math.ceil(targets.length / 2);
  const rawBatches =
    targets.length <= 5
      ? [targets]
      : [targets.slice(0, mid), targets.slice(mid)];

  const batches = rawBatches.map((items, idx) => {
    const phaseNums = Array.from(new Set(items.map((i) => i.phaseNumber)));
    return {
      label:
        batchesLabel(idx, rawBatches.length, phaseNums, items[0]?.phaseTitle),
      items,
    };
  });

  const totalBatches = batches.length;
  let completedBatches = 0;
  let enrichedCount = 0;

  const report = params.reportProgress ?? (() => {});
  report({
    step: 0,
    total: totalBatches,
    label: `Memperkaya prompt detail Antigravity (${totalBatches} batch paralel)...`,
  });

  const results = await Promise.allSettled(
    batches.map(async (batch) => {
      try {
        const count = await generatePromptsForTaskBatch({
          config: params.config,
          projectTitle: project.title,
          techStackSummary: project.techStackSummary,
          preferredAgent: params.preferredAgent,
          prdExcerpt,
          phaseTitle: batch.label,
          signal: params.signal,
          batchTasks: batch.items.map((row) => ({
            id: row.id,
            code: row.code,
            title: row.title,
            description: row.description,
            acceptanceCriteria: safeJsonParse<string[]>(
              row.acceptanceCriteriaJson,
              []
            ),
            recommendedModelsJson: row.recommendedModelsJson,
          })),
        });
        enrichedCount += count;
      } finally {
        completedBatches += 1;
        report({
          step: completedBatches,
          total: totalBatches,
          label: `Memperkaya prompt Antigravity (${completedBatches}/${totalBatches} batch)...`,
        });
      }
    })
  );

  const firstRejected = results.find(
    (r): r is PromiseRejectedResult => r.status === "rejected"
  );
  if (enrichedCount === 0 && firstRejected) {
    throw firstRejected.reason;
  }

  return { enrichedCount, totalTarget: targets.length };
}

function batchesLabel(
  idx: number,
  total: number,
  phaseNums: number[],
  fallbackTitle?: string
): string {
  if (total === 1) {
    return fallbackTitle || "Semua Fase";
  }
  return `Batch ${idx + 1}/${total} (Fase ${phaseNums.join(", ")})`;
}

export async function enrichSingleTaskPrompt(params: {
  config: LlmConfig;
  taskId: string;
  preferredAgent: string;
}): Promise<boolean> {
  const db = getDb();
  const row = db.select().from(tasks).where(eq(tasks.id, params.taskId)).get();
  if (!row) {
    throw new LlmError("Task tidak ditemukan.", 404);
  }

  const project = db
    .select()
    .from(projects)
    .where(eq(projects.id, row.projectId))
    .get();
  if (!project) {
    throw new LlmError("Proyek tidak ditemukan.", 404);
  }

  const latestPrd = db
    .select()
    .from(prdVersions)
    .where(eq(prdVersions.projectId, row.projectId))
    .orderBy(desc(prdVersions.versionNumber))
    .get();

  const updatedCount = await generatePromptsForTaskBatch({
    config: params.config,
    projectTitle: project.title,
    techStackSummary: project.techStackSummary,
    preferredAgent: params.preferredAgent,
    prdExcerpt: extractRelevantPrdExcerpt(
      latestPrd?.markdown || `Ide proyek: ${project.idea}`
    ),
    phaseTitle: `Fase ${row.phaseNumber}: ${row.phaseTitle}`,
    batchTasks: [
      {
        id: row.id,
        code: row.code,
        title: row.title,
        description: row.description,
        acceptanceCriteria: safeJsonParse<string[]>(
          row.acceptanceCriteriaJson,
          []
        ),
        recommendedModelsJson: row.recommendedModelsJson,
      },
    ],
  });

  if (updatedCount === 0) {
    throw new LlmError(
      `Model belum mengembalikan format prompt yang cocok untuk ${row.code}. Silakan coba ulang.`,
      502
    );
  }

  return true;
}
