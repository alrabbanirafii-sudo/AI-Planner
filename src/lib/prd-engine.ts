import {
  callLlmTextWithMeta,
  extractJsonFromText,
  LlmError,
  type LlmConfig,
} from "@/lib/llm";
import { normalizePrdSections } from "@/lib/prd-normalizer";
import {
  buildPrdGenerationUserPrompt,
  buildPrdRevisionUserPrompt,
  PRD_PART_A_SYSTEM_PROMPT,
  PRD_PART_B_SYSTEM_PROMPT,
  PRD_REVISION_PATCH_SYSTEM_PROMPT,
  type PrdGenerationOutput,
} from "@/lib/prompts";
import {
  createThrottledProgress,
  type ProgressReporter,
} from "@/lib/sse-server";
import type { ClarifyingAnswer, PrdSection } from "@/types/planner";

interface PrdMetaCandidate {
  projectTitle?: string;
  techStackSummary?: string;
  recommendedTarget?: string;
  summary?: string;
  assistantReply?: string;
}

const SLUG_MAP: Record<string, { slug: string; title: string }> = {
  overview: { slug: "overview", title: "Overview" },
  requirements: { slug: "requirements", title: "Requirements" },
  "core-features": { slug: "core-features", title: "Core Features" },
  "user-flow": { slug: "user-flow", title: "User Flow" },
  architecture: { slug: "architecture", title: "Architecture" },
  "database-schema": { slug: "database-schema", title: "Database Schema" },
  "tech-stack": { slug: "tech-stack", title: "Tech Stack" },
};

function normalizeSectionSlug(rawSlug: string): string {
  const cleaned = rawSlug
    .toLowerCase()
    .trim()
    .replace(/^[0-9]+[\s._-]*/, "")
    .replace(/[\s_]+/g, "-");

  if (cleaned in SLUG_MAP) return cleaned;
  if (cleaned.includes("overview")) return "overview";
  if (cleaned.includes("requirement")) return "requirements";
  if (cleaned.includes("feature")) return "core-features";
  if (cleaned.includes("flow")) return "user-flow";
  if (cleaned.includes("arch")) return "architecture";
  if (cleaned.includes("schema") || cleaned.includes("database")) {
    return "database-schema";
  }
  if (cleaned.includes("tech") || cleaned.includes("stack")) {
    return "tech-stack";
  }
  return cleaned;
}

function cleanSectionMarkdown(rawContent: string, title: string): string {
  let content = rawContent.trim();
  content = content.replace(/^```(?:markdown|md)?\s*\r?\n/i, "");
  content = content.replace(/\r?\n```\s*$/i, "");
  // Strip duplicated top heading if LLM emitted ## Overview or ## 1. Overview
  const escapedTitle = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const headingPattern = new RegExp(
    `^#{1,2}\\s+(?:\\d+[.)]\\s*)?${escapedTitle}\\s*(?:\\r?\\n)+`,
    "i"
  );
  content = content.replace(headingPattern, "");
  return content.trim();
}

export function parseDelimitedPrdResponse(rawText: string): {
  meta: PrdMetaCandidate;
  sections: Partial<PrdSection>[];
} {
  const trimmed = rawText.trim();
  const sectionMatches = Array.from(
    trimmed.matchAll(/<<<SECTION:\s*([^>\r\n]+?)\s*>>>/gi)
  );

  if (sectionMatches.length === 0) {
    // Legacy JSON fallback if a model outputs JSON instead of delimited blocks
    const jsonOut = extractJsonFromText<Partial<PrdGenerationOutput>>(trimmed);
    return {
      meta: {
        projectTitle: jsonOut.projectTitle,
        techStackSummary: jsonOut.techStackSummary,
        recommendedTarget: jsonOut.recommendedTarget,
        summary: jsonOut.summary,
        assistantReply: jsonOut.assistantReply,
      },
      sections: Array.isArray(jsonOut.sections) ? jsonOut.sections : [],
    };
  }

  const firstIdx = sectionMatches[0].index ?? 0;
  const metaText = trimmed
    .slice(0, firstIdx)
    .replace(/<<<META>>>/gi, "")
    .trim();

  let meta: PrdMetaCandidate = {};
  if (metaText) {
    try {
      meta = extractJsonFromText<PrdMetaCandidate>(metaText);
    } catch {
      meta = {};
    }
  }

  const sections: Partial<PrdSection>[] = [];
  for (let i = 0; i < sectionMatches.length; i += 1) {
    const match = sectionMatches[i];
    const startIdx = (match.index ?? 0) + match[0].length;
    const endIdx =
      i + 1 < sectionMatches.length
        ? (sectionMatches[i + 1].index ?? trimmed.length)
        : trimmed.length;

    const rawBody = trimmed
      .slice(startIdx, endIdx)
      .replace(/<<<END(?:_PRD)?>>>\s*$/i, "")
      .trim();

    const slug = normalizeSectionSlug(match[1]);
    const metaInfo = SLUG_MAP[slug];
    const title = metaInfo?.title || match[1].trim();
    const content = cleanSectionMarkdown(rawBody, title);

    if (content) {
      sections.push({
        slug,
        title,
        content,
      });
    }
  }

  return { meta, sections };
}

export function mergePrdSectionPatch(
  existingSections: PrdSection[],
  patchedSections: Partial<PrdSection>[]
): PrdSection[] {
  const normalizedExisting = normalizePrdSections(existingSections);
  const patchMap = new Map<string, string>();

  for (const patch of patchedSections) {
    const slug = normalizeSectionSlug(patch.slug || patch.title || "");
    const content = patch.content?.trim();
    if (slug && content && content.length > 10) {
      patchMap.set(slug, content);
    }
  }

  return normalizedExisting.map((sec) => {
    const updated = patchMap.get(sec.slug);
    return updated ? { ...sec, content: updated } : sec;
  });
}

async function runPrdBranchWithRetry(params: {
  config: LlmConfig;
  systemPrompt: string;
  userPrompt: string;
  thinkingLevel: "low" | "medium";
  expectedSlugs: string[];
  onChunk?: () => void;
  signal?: AbortSignal;
}) {
  const first = await callLlmTextWithMeta({
    config: params.config,
    systemPrompt: params.systemPrompt,
    userPrompt: params.userPrompt,
    jsonMode: false,
    temperature: 0.35,
    maxTokens: 12288,
    thinkingLevel: params.thinkingLevel,
    signal: params.signal,
    onChunk: params.onChunk ? () => params.onChunk?.() : undefined,
  });

  try {
    const parsed = parseDelimitedPrdResponse(first.text);
    const matchedCount = parsed.sections.filter(
      (s) => s.slug && params.expectedSlugs.includes(s.slug)
    ).length;

    if (!first.truncated && matchedCount >= Math.min(2, params.expectedSlugs.length)) {
      return parsed;
    }
    if (matchedCount === params.expectedSlugs.length) {
      return parsed;
    }
  } catch {
    // Fall through to retry
  }

  const second = await callLlmTextWithMeta({
    config: params.config,
    systemPrompt: params.systemPrompt,
    userPrompt: `${params.userPrompt}\n\nCATATAN PENTING: Keluarkan format <<<SECTION:...>>> lengkap untuk semua bagian yang diminta dengan isi tajam dan padat.`,
    jsonMode: false,
    temperature: 0.2,
    maxTokens: params.config.provider === "gemini" ? 20480 : 8192,
    thinkingLevel: params.thinkingLevel,
    signal: params.signal,
    onChunk: params.onChunk ? () => params.onChunk?.() : undefined,
  });

  return parseDelimitedPrdResponse(second.text);
}

export async function generateParallelPrd(params: {
  config: LlmConfig;
  idea: string;
  answers: ClarifyingAnswer[];
  extraInstruction?: string;
  existingTitle?: string;
  reportProgress?: ProgressReporter;
  stepBase?: number;
  totalSteps?: number;
  signal?: AbortSignal;
}): Promise<PrdGenerationOutput> {
  const report = params.reportProgress ?? (() => {});
  const throttled = createThrottledProgress(report, 420);
  const stepBase = params.stepBase ?? 1;
  const totalSteps = params.totalSteps ?? 4;

  const userPrompt = buildPrdGenerationUserPrompt({
    idea: params.idea,
    answers: params.answers,
    extraInstruction: params.extraInstruction,
    existingTitle: params.existingTitle,
  });

  report({
    step: stepBase,
    total: totalSteps,
    label: "Menyusun Produk & Arsitektur PRD (2 bagian paralel)...",
  });

  let finishedBranches = 0;
  let chunkTicks = 0;

  const branchA = runPrdBranchWithRetry({
    config: params.config,
    systemPrompt: PRD_PART_A_SYSTEM_PROMPT,
    userPrompt,
    thinkingLevel: "low",
    expectedSlugs: ["overview", "requirements", "core-features", "user-flow"],
    signal: params.signal,
    onChunk: () => {
      chunkTicks += 1;
      throttled({
        step: Math.min(stepBase + finishedBranches, totalSteps - 1),
        total: totalSteps,
        label:
          finishedBranches === 0
            ? `Menulis PRD secara paralel (${chunkTicks > 3 ? "hampir masuk fase gabung" : "bagian 1-4 & 5-7"})...`
            : "Menyelesaikan bagian arsitektur & database...",
      });
    },
  }).then((res) => {
    finishedBranches += 1;
    report({
      step: Math.min(stepBase + finishedBranches, totalSteps - 1),
      total: totalSteps,
      label: "Bagian 1-4 (Produk & User Flow) selesai...",
    });
    return res;
  });

  const branchB = runPrdBranchWithRetry({
    config: params.config,
    systemPrompt: PRD_PART_B_SYSTEM_PROMPT,
    userPrompt,
    thinkingLevel: "medium",
    expectedSlugs: ["architecture", "database-schema", "tech-stack"],
    signal: params.signal,
    onChunk: () => {
      chunkTicks += 1;
      throttled({
        step: Math.min(stepBase + finishedBranches, totalSteps - 1),
        total: totalSteps,
        label:
          finishedBranches === 0
            ? "Menulis Spesifikasi Produk & Arsitektur secara paralel..."
            : "Menyelesaikan rincian spesifikasi produk...",
      });
    },
  }).then((res) => {
    finishedBranches += 1;
    report({
      step: Math.min(stepBase + finishedBranches, totalSteps - 1),
      total: totalSteps,
      label: "Bagian 5-7 (Architecture, Database & Stack) selesai...",
    });
    return res;
  });

  const [partA, partB] = await Promise.all([branchA, branchB]);

  report({
    step: totalSteps,
    total: totalSteps,
    label: "Menggabungkan & menyimpan PRD 7 bagian...",
  });

  const mergedSections = normalizePrdSections([
    ...partA.sections,
    ...partB.sections,
  ]);

  return {
    projectTitle:
      partA.meta.projectTitle?.trim() ||
      params.existingTitle?.trim() ||
      "Proyek Aplikasi",
    techStackSummary:
      partA.meta.techStackSummary?.trim() ||
      "Next.js + Tailwind CSS + Database",
    recommendedTarget:
      partA.meta.recommendedTarget?.trim() || "Web App Fullstack",
    summary: partA.meta.summary?.trim() || "Draft awal PRD 7 bagian (Versi 1)",
    assistantReply:
      partA.meta.assistantReply?.trim() ||
      "PRD 7 bagian sudah tersusun di panel/tab Dokumen PRD berdasarkan arahanmu.",
    sections: mergedSections,
  };
}

export async function revisePrdWithPatch(params: {
  config: LlmConfig;
  projectTitle: string;
  currentSections: PrdSection[];
  currentPrdMarkdown: string;
  currentTechStackSummary: string;
  currentRecommendedTarget: string;
  userFeedback: string;
  recentChat: Array<{ role: string; content: string }>;
  reportProgress?: ProgressReporter;
  signal?: AbortSignal;
}): Promise<PrdGenerationOutput> {
  const report = params.reportProgress ?? (() => {});
  const throttled = createThrottledProgress(report, 380);

  report({
    step: 1,
    total: 3,
    label: "Menganalisis bagian PRD yang terdampak revisi...",
  });

  const userPrompt = buildPrdRevisionUserPrompt({
    projectTitle: params.projectTitle,
    currentPrdMarkdown: params.currentPrdMarkdown,
    userFeedback: params.userFeedback,
    recentChat: params.recentChat,
  });

  const runPatch = async (extraNote = "", temp = 0.3, tokens = 12288) => {
    const res = await callLlmTextWithMeta({
      config: params.config,
      systemPrompt: PRD_REVISION_PATCH_SYSTEM_PROMPT,
      userPrompt: extraNote ? `${userPrompt}\n\n${extraNote}` : userPrompt,
      jsonMode: false,
      temperature: temp,
      maxTokens: tokens,
      thinkingLevel: "low",
      signal: params.signal,
      onChunk: (_acc, chars) => {
        const kb = (chars / 1024).toFixed(1);
        throttled({
          step: 2,
          total: 3,
          label: `Menulis patch bagian yang diperbarui (${kb} KB)...`,
        });
      },
    });
    return {
      raw: res,
      parsed: parseDelimitedPrdResponse(res.text),
    };
  };

  let attempt = await runPatch();
  if (attempt.raw.truncated || attempt.parsed.sections.length === 0) {
    report({
      step: 2,
      total: 3,
      label: "Menyempurnakan patch revisi PRD...",
    });
    attempt = await runPatch(
      "CATATAN PENTING: Pastikan mengembalikan <<<META>>> dan minimal 1 blok <<<SECTION:slug>>> berisi bagian yang diperbarui.",
      0.2,
      params.config.provider === "gemini" ? 16384 : 8192
    );
  }

  if (attempt.parsed.sections.length === 0) {
    throw new LlmError(
      "Model tidak mengembalikan bagian PRD yang diperbarui. Coba jelaskan revisi lebih spesifik.",
      502
    );
  }

  report({
    step: 3,
    total: 3,
    label: "Menggabungkan patch & menyimpan versi baru...",
  });

  const mergedSections = mergePrdSectionPatch(
    params.currentSections,
    attempt.parsed.sections
  );

  return {
    projectTitle:
      attempt.parsed.meta.projectTitle?.trim() || params.projectTitle,
    techStackSummary:
      attempt.parsed.meta.techStackSummary?.trim() ||
      params.currentTechStackSummary,
    recommendedTarget:
      attempt.parsed.meta.recommendedTarget?.trim() ||
      params.currentRecommendedTarget,
    summary:
      attempt.parsed.meta.summary?.trim() ||
      `Revisi: ${params.userFeedback.slice(0, 60)}`,
    assistantReply:
      attempt.parsed.meta.assistantReply?.trim() ||
      "Bagian PRD yang terkait sudah diperbarui ke versi baru.",
    sections: mergedSections,
  };
}
