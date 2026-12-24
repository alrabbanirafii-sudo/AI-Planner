import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { prdVersions, projects, tasks } from "@/db/schema";
import {
  formatTaskPromptForAgent,
  resolveModelRecommendation,
} from "@/lib/model-recommendations";
import {
  assemblePrdMarkdown,
  type GeneratedTaskItem,
  type PrdGenerationOutput,
} from "@/lib/prompts";
import type { ModelTier, PrdSection, TaskComplexity } from "@/types/planner";

const CANONICAL_SECTIONS: Array<{ slug: string; title: string }> = [
  { slug: "overview", title: "Overview" },
  { slug: "requirements", title: "Requirements" },
  { slug: "core-features", title: "Core Features" },
  { slug: "user-flow", title: "User Flow" },
  { slug: "architecture", title: "Architecture" },
  { slug: "database-schema", title: "Database Schema" },
  { slug: "tech-stack", title: "Tech Stack" },
];

export function normalizePrdSections(
  rawSections: Partial<PrdSection>[] | undefined
): PrdSection[] {
  const incoming = Array.isArray(rawSections) ? rawSections : [];
  const matchesCanonical = (
    sec: Partial<PrdSection> | undefined,
    canonical: { slug: string; title: string }
  ) =>
    Boolean(
      sec &&
        (sec.slug?.toLowerCase() === canonical.slug ||
          sec.title?.toLowerCase() === canonical.title.toLowerCase())
    );

  const usedIndices = new Set<number>();

  return CANONICAL_SECTIONS.map((canonical, idx) => {
    const matchedIdx = incoming.findIndex((s) => matchesCanonical(s, canonical));
    let matched: Partial<PrdSection> | undefined;

    if (matchedIdx !== -1) {
      matched = incoming[matchedIdx];
      usedIndices.add(matchedIdx);
    } else if (
      idx < incoming.length &&
      !usedIndices.has(idx) &&
      !CANONICAL_SECTIONS.some((other) => matchesCanonical(incoming[idx], other))
    ) {
      matched = incoming[idx];
      usedIndices.add(idx);
    }

    return {
      id: `sec-${idx + 1}`,
      slug: canonical.slug,
      title: matched?.title?.trim() || canonical.title,
      content:
        matched?.content?.trim() ||
        `Bagian ${canonical.title} belum terisi detail. Minta AI melengkapi bagian ini melalui chat.`,
    };
  });
}

export function saveNewPrdVersion(params: {
  projectId: string;
  output: PrdGenerationOutput;
}) {
  const db = getDb();
  const existingLatest = db
    .select()
    .from(prdVersions)
    .where(eq(prdVersions.projectId, params.projectId))
    .orderBy(desc(prdVersions.versionNumber))
    .get();

  const nextVersion = existingLatest ? existingLatest.versionNumber + 1 : 1;
  const sections = normalizePrdSections(params.output.sections);
  const title = params.output.projectTitle?.trim() || "Proyek Aplikasi";
  const markdown = assemblePrdMarkdown(title, sections);
  const now = Date.now();

  db.insert(prdVersions)
    .values({
      id: crypto.randomUUID(),
      projectId: params.projectId,
      versionNumber: nextVersion,
      title,
      summary: params.output.summary?.trim() || `Versi ${nextVersion}`,
      markdown,
      sectionsJson: JSON.stringify(sections),
      createdAt: now,
    })
    .run();

  db.update(projects)
    .set({
      title,
      techStackSummary: params.output.techStackSummary?.trim() || "",
      recommendedTarget: params.output.recommendedTarget?.trim() || "",
      status: "planned",
      updatedAt: now,
    })
    .where(eq(projects.id, params.projectId))
    .run();

  return { versionNumber: nextVersion, sections, markdown, title };
}

export function replaceProjectTasks(params: {
  projectId: string;
  projectTitle: string;
  techStackSummary: string;
  preferredAgent: string;
  generatedTasks: GeneratedTaskItem[];
}) {
  const db = getDb();
  const now = Date.now();

  const normalizedTasks = params.generatedTasks.map((raw, index) => {
    const complexity: TaskComplexity = (
      ["low", "medium", "high"].includes(String(raw.complexity).toLowerCase())
        ? String(raw.complexity).toLowerCase()
        : "medium"
    ) as TaskComplexity;

    const recommendedTier: ModelTier = (
      ["fast", "balanced", "reasoning", "frontend"].includes(
        String(raw.recommendedTier).toLowerCase()
      )
        ? String(raw.recommendedTier).toLowerCase()
        : complexity === "high"
        ? "reasoning"
        : complexity === "low"
        ? "fast"
        : "balanced"
    ) as ModelTier;

    const code =
      raw.code?.trim() || `T-${String(index + 1).padStart(2, "0")}`;
    const title = raw.title?.trim() || `Task ${index + 1}`;
    const description = raw.description?.trim() || title;
    const acceptanceCriteria = Array.isArray(raw.acceptanceCriteria)
      ? raw.acceptanceCriteria.map((c) => String(c).trim()).filter(Boolean)
      : [];

    const hasExplicitPrompt =
      typeof raw.antigravityPrompt === "string" &&
      raw.antigravityPrompt.trim().length > 40;
    const isEnriched =
      typeof raw.promptEnriched === "boolean"
        ? raw.promptEnriched
        : hasExplicitPrompt;

    const recommendation = resolveModelRecommendation(
      complexity,
      recommendedTier,
      raw.modelReason,
      isEnriched
    );

    const antigravityPrompt = formatTaskPromptForAgent({
      agentName: params.preferredAgent,
      projectTitle: params.projectTitle,
      techStackSummary: params.techStackSummary,
      code,
      title,
      description,
      acceptanceCriteria,
      rawPrompt: raw.antigravityPrompt,
    });

    return {
      id: crypto.randomUUID(),
      projectId: params.projectId,
      phaseNumber: Number(raw.phaseNumber) || 1,
      phaseTitle: raw.phaseTitle?.trim() || "Fase Eksekusi",
      orderIndex: index + 1,
      code,
      title,
      description,
      complexity,
      recommendedTier: recommendation.tier,
      recommendedModelsJson: JSON.stringify(recommendation),
      antigravityPrompt,
      acceptanceCriteriaJson: JSON.stringify(acceptanceCriteria),
      status: "todo",
      notes: "",
      createdAt: now,
      updatedAt: now,
    };
  });

  db.transaction((tx) => {
    tx.delete(tasks).where(eq(tasks.projectId, params.projectId)).run();
    for (const item of normalizedTasks) {
      tx.insert(tasks).values(item).run();
    }
    tx.update(projects)
      .set({ updatedAt: now })
      .where(eq(projects.id, params.projectId))
      .run();
  });

  return normalizedTasks.length;
}
