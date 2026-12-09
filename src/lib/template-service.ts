import crypto from "node:crypto";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  customTemplates,
  designSpecs,
  messages,
  prdVersions,
  projectFlows,
  projects,
  tasks,
} from "@/db/schema";
import { slugifyFilename } from "@/lib/export-builder";
import { replaceProjectTasks, saveNewPrdVersion } from "@/lib/prd-normalizer";
import { safeJsonParse, serializeProject, serializeTask } from "@/lib/serializers";
import { BUILTIN_TEMPLATES } from "@/lib/templates-catalog";
import type {
  BlueprintExportPayload,
  DesignStylePreset,
  ModelTier,
  PrdSection,
  StarterTemplate,
  TaskComplexity,
  TemplateDesignSpecSeed,
  TemplateFlowSeed,
  TemplateTaskSeed,
} from "@/types/planner";

function serializeCustomTemplateRow(
  row: typeof customTemplates.$inferSelect
): StarterTemplate {
  const flow = row.flowJson
    ? safeJsonParse<TemplateFlowSeed | null>(row.flowJson, null)
    : null;
  const designSpec = row.designSpecJson
    ? safeJsonParse<TemplateDesignSpecSeed | null>(row.designSpecJson, null)
    : null;

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    category: "custom",
    stack: safeJsonParse<string[]>(row.stackJson, []),
    recommendedTarget: row.recommendedTarget,
    folderTree: row.folderTree,
    installPrompt: row.installPrompt,
    prdSections: safeJsonParse<PrdSection[]>(row.prdSectionsJson, []),
    tasks: safeJsonParse<TemplateTaskSeed[]>(row.tasksJson, []),
    ...(flow ? { flow } : {}),
    ...(designSpec ? { designSpec } : {}),
    isCustom: true,
    sourceProjectId: row.sourceProjectId || undefined,
    createdAt: row.createdAt,
  };
}

export function listAllTemplates(): StarterTemplate[] {
  const db = getDb();
  const customRows = db
    .select()
    .from(customTemplates)
    .orderBy(desc(customTemplates.createdAt))
    .all();

  const customs = customRows.map(serializeCustomTemplateRow);
  return [...customs, ...BUILTIN_TEMPLATES];
}

export function findTemplateBySlug(slug: string): StarterTemplate | null {
  const builtIn = BUILTIN_TEMPLATES.find((t) => t.slug === slug);
  if (builtIn) return builtIn;

  const db = getDb();
  const customRow = db
    .select()
    .from(customTemplates)
    .where(eq(customTemplates.slug, slug))
    .get();

  return customRow ? serializeCustomTemplateRow(customRow) : null;
}

export function cloneTemplateToProject(params: {
  slug: string;
  preferredAgent: string;
}) {
  const template = findTemplateBySlug(params.slug);
  if (!template) return null;

  const db = getDb();
  const projectId = crypto.randomUUID();
  const now = Date.now();
  const techStackSummary = template.stack.join(" + ");

  db.insert(projects)
    .values({
      id: projectId,
      title: template.title,
      idea: `Dimulai dari template: ${template.title} (${template.summary})`,
      status: "planned",
      techStackSummary,
      recommendedTarget: template.recommendedTarget,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  const restoredExtras: string[] = [];
  if (template.flow) restoredExtras.push("App Flow");
  if (template.designSpec) restoredExtras.push("Design Spec");

  const extrasNote =
    restoredExtras.length > 0
      ? ` Konteks ${restoredExtras.join(" & ")} juga sudah dipulihkan.`
      : "";

  db.insert(messages)
    .values({
      id: crypto.randomUUID(),
      projectId,
      role: "assistant",
      content: `Proyek dibuat dari blueprint "${template.title}". PRD dan daftar task bawaan sudah siap di panel/tab Dokumen PRD dan tab Task Benchmark.${extrasNote} Kamu bisa langsung minta penyesuaian lewat chat ini.`,
      kind: "prd_update",
      metadataJson: JSON.stringify({ versionNumber: 1 }),
      createdAt: now,
    })
    .run();

  if (template.prdSections.length > 0) {
    saveNewPrdVersion({
      projectId,
      output: {
        projectTitle: template.title,
        techStackSummary,
        recommendedTarget: template.recommendedTarget,
        summary: `Versi awal dari blueprint ${template.title}`,
        assistantReply: "",
        sections: template.prdSections,
      },
    });
  }

  if (template.tasks.length > 0) {
    replaceProjectTasks({
      projectId,
      projectTitle: template.title,
      techStackSummary,
      preferredAgent: params.preferredAgent,
      generatedTasks: template.tasks,
    });
  }

  const prdVersionNumber = template.prdSections.length > 0 ? 1 : 0;

  if (template.flow) {
    db.insert(projectFlows)
      .values({
        id: crypto.randomUUID(),
        projectId,
        prdVersionNumber,
        versionNumber: 1,
        summary: template.flow.summary,
        userFlowMermaid: template.flow.userFlowMermaid,
        erdMermaid: template.flow.erdMermaid,
        routeMapMarkdown: template.flow.routeMapMarkdown,
        markdown: template.flow.markdown,
        createdAt: now,
      })
      .run();
  }

  if (template.designSpec) {
    db.insert(designSpecs)
      .values({
        id: crypto.randomUUID(),
        projectId,
        prdVersionNumber,
        versionNumber: 1,
        stylePreset: template.designSpec.stylePreset || "auto",
        summary: template.designSpec.summary,
        markdown: template.designSpec.markdown,
        externalPrompt: template.designSpec.externalPrompt,
        createdAt: now,
      })
      .run();
  }

  const created = db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();

  return created ? serializeProject(created) : null;
}

export function saveProjectAsCustomTemplate(params: {
  projectId: string;
  title?: string;
  summary?: string;
}): StarterTemplate | null {
  const db = getDb();
  const projectRow = db
    .select()
    .from(projects)
    .where(eq(projects.id, params.projectId))
    .get();

  if (!projectRow) return null;

  const latestPrd = db
    .select()
    .from(prdVersions)
    .where(eq(prdVersions.projectId, params.projectId))
    .orderBy(desc(prdVersions.versionNumber))
    .get();

  const taskRows = db
    .select()
    .from(tasks)
    .where(eq(tasks.projectId, params.projectId))
    .orderBy(asc(tasks.phaseNumber), asc(tasks.orderIndex))
    .all();

  const latestFlow = db
    .select()
    .from(projectFlows)
    .where(eq(projectFlows.projectId, params.projectId))
    .orderBy(desc(projectFlows.versionNumber))
    .get();

  const latestDesignSpec = db
    .select()
    .from(designSpecs)
    .where(eq(designSpecs.projectId, params.projectId))
    .orderBy(desc(designSpecs.versionNumber))
    .get();

  const flowSeed: TemplateFlowSeed | undefined = latestFlow
    ? {
        summary: latestFlow.summary,
        userFlowMermaid: latestFlow.userFlowMermaid,
        erdMermaid: latestFlow.erdMermaid,
        routeMapMarkdown: latestFlow.routeMapMarkdown,
        markdown: latestFlow.markdown,
      }
    : undefined;

  const validPreset = (["auto", "clean", "dark", "editorial"] as const).includes(
    latestDesignSpec?.stylePreset as DesignStylePreset
  )
    ? (latestDesignSpec?.stylePreset as DesignStylePreset)
    : "auto";

  const designSpecSeed: TemplateDesignSpecSeed | undefined = latestDesignSpec
    ? {
        stylePreset: validPreset,
        summary: latestDesignSpec.summary,
        markdown: latestDesignSpec.markdown,
        externalPrompt: latestDesignSpec.externalPrompt,
      }
    : undefined;

  const prdSections = latestPrd
    ? safeJsonParse<PrdSection[]>(latestPrd.sectionsJson, [])
    : [];
  const parsedTasks: TemplateTaskSeed[] = taskRows.map((row) => {
    const t = serializeTask(row);
    return {
      phaseNumber: t.phaseNumber,
      phaseTitle: t.phaseTitle,
      code: t.code,
      title: t.title,
      description: t.description,
      complexity: t.complexity,
      recommendedTier: t.recommendedTier,
      modelReason: t.recommendation.reason,
      acceptanceCriteria: t.acceptanceCriteria,
      antigravityPrompt: t.antigravityPrompt,
    };
  });

  const cleanTitle = params.title?.trim() || projectRow.title;
  const cleanSummary =
    params.summary?.trim() ||
    projectRow.idea.slice(0, 140) ||
    `Template kustom dari proyek ${cleanTitle}`;

  const stack = projectRow.techStackSummary
    ? projectRow.techStackSummary
        .split(/\s*[+,]\s*/)
        .map((s) => s.trim())
        .filter(Boolean)
    : ["Next.js", "TypeScript", "Tailwind CSS"];

  const baseSlug = slugifyFilename(cleanTitle);
  const existingSameSlug = db
    .select({ id: customTemplates.id })
    .from(customTemplates)
    .where(eq(customTemplates.slug, baseSlug))
    .get();
  const builtInConflict = BUILTIN_TEMPLATES.some((t) => t.slug === baseSlug);
  const uniqueSlug =
    existingSameSlug || builtInConflict
      ? `${baseSlug}-${Date.now().toString(36).slice(-4)}`
      : baseSlug;

  const folderTree = `${baseSlug}/
├── src/
│   ├── app/
│   │   ├── api/
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   ├── db/
│   └── lib/
└── package.json`;

  const extraContextNote = [
    flowSeed ? "FLOW.md (App Flow & ERD)" : null,
    designSpecSeed ? "DESIGN.md (Design Spec)" : null,
  ]
    .filter(Boolean)
    .join(" dan ");

  const installPrompt = [
    `[Prompt Install Blueprint Pribadi: ${cleanTitle}]`,
    "",
    `Role: Senior Fullstack Engineer untuk membangun "${cleanTitle}" dari awal di folder workspace ini.`,
    "",
    `Stack Acuan: ${stack.join(" + ")}`,
    `Ringkasan: ${cleanSummary}`,
    ...(extraContextNote
      ? [`Konteks Tambahan Tersedia: ${extraContextNote}`]
      : []),
    "",
    `Langkah Setup:`,
    `1. Siapkan kerangka proyek sesuai stack di atas dan konfigurasi koneksi database lokal.`,
    `2. Implementasikan modul inti sesuai PRD (${prdSections.length} bagian) dan ${parsedTasks.length} task benchmark yang disertakan.`,
    `3. Jalankan build & verifikasi localhost setelah selesai.`,
  ].join("\n");

  const id = crypto.randomUUID();
  const now = Date.now();

  db.insert(customTemplates)
    .values({
      id,
      slug: uniqueSlug,
      title: cleanTitle,
      summary: cleanSummary,
      stackJson: JSON.stringify(stack),
      recommendedTarget: projectRow.recommendedTarget || "Web App Fullstack",
      folderTree,
      installPrompt,
      prdSectionsJson: JSON.stringify(prdSections),
      tasksJson: JSON.stringify(parsedTasks),
      flowJson: flowSeed ? JSON.stringify(flowSeed) : "",
      designSpecJson: designSpecSeed ? JSON.stringify(designSpecSeed) : "",
      sourceProjectId: params.projectId,
      createdAt: now,
    })
    .run();

  const saved = db
    .select()
    .from(customTemplates)
    .where(eq(customTemplates.id, id))
    .get();

  return saved ? serializeCustomTemplateRow(saved) : null;
}

export function deleteCustomTemplate(slug: string): boolean {
  const db = getDb();
  const existing = db
    .select({ id: customTemplates.id })
    .from(customTemplates)
    .where(eq(customTemplates.slug, slug))
    .get();

  if (!existing) return false;
  db.delete(customTemplates).where(eq(customTemplates.id, existing.id)).run();
  return true;
}

export function buildBlueprintExportPayload(
  slug: string
): BlueprintExportPayload | null {
  const template = findTemplateBySlug(slug);
  if (!template) return null;

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    blueprint: {
      title: template.title,
      summary: template.summary,
      stack: template.stack,
      recommendedTarget: template.recommendedTarget,
      folderTree: template.folderTree,
      installPrompt: template.installPrompt,
      prdSections: template.prdSections,
      tasks: template.tasks,
      ...(template.flow ? { flow: template.flow } : {}),
      ...(template.designSpec ? { designSpec: template.designSpec } : {}),
    },
  };
}

function resolveUniqueCustomSlug(baseTitle: string): string {
  const db = getDb();
  const baseSlug = slugifyFilename(baseTitle) || "blueprint";
  const existingSameSlug = db
    .select({ id: customTemplates.id })
    .from(customTemplates)
    .where(eq(customTemplates.slug, baseSlug))
    .get();
  const builtInConflict = BUILTIN_TEMPLATES.some((t) => t.slug === baseSlug);
  return existingSameSlug || builtInConflict
    ? `${baseSlug}-${Date.now().toString(36).slice(-4)}`
    : baseSlug;
}

function clampText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

export function importCustomBlueprint(raw: unknown): StarterTemplate {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Struktur JSON blueprint tidak valid.");
  }

  const root = raw as Record<string, unknown>;
  const source =
    root.blueprint &&
    typeof root.blueprint === "object" &&
    !Array.isArray(root.blueprint)
      ? (root.blueprint as Record<string, unknown>)
      : root;

  const title = clampText(source.title, 120);
  if (title.length < 2) {
    throw new Error(
      "Field 'title' blueprint wajib diisi (minimal 2 karakter)."
    );
  }

  const summary =
    clampText(source.summary, 600) || `Blueprint impor: ${title}`;

  const rawStack = Array.isArray(source.stack)
    ? source.stack
        .map((item) => clampText(item, 60))
        .filter(Boolean)
        .slice(0, 20)
    : [];
  const stack =
    rawStack.length > 0 ? rawStack : ["Next.js", "TypeScript", "Tailwind CSS"];

  const recommendedTarget =
    clampText(source.recommendedTarget, 100) || "Web App Fullstack";

  const uniqueSlug = resolveUniqueCustomSlug(title);

  const folderTree =
    clampText(source.folderTree, 12_000) ||
    `${uniqueSlug}/\n├── src/\n│   ├── app/\n│   ├── components/\n│   └── lib/\n└── package.json`;

  const installPrompt =
    clampText(source.installPrompt, 20_000) ||
    [
      `[Prompt Install Blueprint: ${title}]`,
      "",
      `Stack Acuan: ${stack.join(" + ")}`,
      `Ringkasan: ${summary}`,
      "",
      "Siapkan struktur proyek dan implementasikan fitur sesuai PRD serta daftar task terlampir.",
    ].join("\n");

  const prdSections: PrdSection[] = Array.isArray(source.prdSections)
    ? source.prdSections
        .slice(0, 30)
        .map((item, idx) => {
          if (!item || typeof item !== "object" || Array.isArray(item)) {
            return null;
          }
          const sec = item as Record<string, unknown>;
          const secTitle = clampText(sec.title, 120) || `Bagian ${idx + 1}`;
          const secSlug =
            clampText(sec.slug, 80) || slugifyFilename(secTitle);
          const secId = clampText(sec.id, 60) || `sec-${idx + 1}`;
          const secContent = clampText(sec.content, 25_000);
          return {
            id: secId,
            slug: secSlug,
            title: secTitle,
            content: secContent,
          };
        })
        .filter((item): item is PrdSection => item !== null)
    : [];

  const tasksSeed: TemplateTaskSeed[] = Array.isArray(source.tasks)
    ? source.tasks
        .slice(0, 100)
        .map((item, idx) => {
          if (!item || typeof item !== "object" || Array.isArray(item)) {
            return null;
          }
          const t = item as Record<string, unknown>;
          const taskTitle = clampText(t.title, 160);
          if (!taskTitle) return null;

          const rawComp = clampText(t.complexity, 20).toLowerCase();
          const complexity: TaskComplexity = (
            ["low", "medium", "high"].includes(rawComp) ? rawComp : "medium"
          ) as TaskComplexity;

          const rawTier = clampText(t.recommendedTier, 20).toLowerCase();
          const recommendedTier: ModelTier = (
            ["fast", "balanced", "reasoning", "frontend"].includes(rawTier)
              ? rawTier
              : complexity === "high"
              ? "reasoning"
              : complexity === "low"
              ? "fast"
              : "balanced"
          ) as ModelTier;

          const phaseNumber =
            typeof t.phaseNumber === "number" &&
            Number.isFinite(t.phaseNumber) &&
            t.phaseNumber >= 1
              ? Math.floor(t.phaseNumber)
              : 1;

          const acceptanceCriteria = Array.isArray(t.acceptanceCriteria)
            ? t.acceptanceCriteria
                .map((c) => clampText(c, 300))
                .filter(Boolean)
                .slice(0, 15)
            : [];

          return {
            phaseNumber,
            phaseTitle:
              clampText(t.phaseTitle, 120) || `Fase ${phaseNumber}`,
            code:
              clampText(t.code, 30) ||
              `T-${String(idx + 1).padStart(2, "0")}`,
            title: taskTitle,
            description: clampText(t.description, 2000) || taskTitle,
            complexity,
            recommendedTier,
            modelReason: clampText(t.modelReason, 500),
            acceptanceCriteria,
            antigravityPrompt: clampText(t.antigravityPrompt, 12_000),
          };
        })
        .filter((item): item is TemplateTaskSeed => item !== null)
    : [];

  let flowSeed: TemplateFlowSeed | undefined;
  if (
    source.flow &&
    typeof source.flow === "object" &&
    !Array.isArray(source.flow)
  ) {
    const f = source.flow as Record<string, unknown>;
    const userFlowMermaid = clampText(f.userFlowMermaid, 20_000);
    const erdMermaid = clampText(f.erdMermaid, 20_000);
    const routeMapMarkdown = clampText(f.routeMapMarkdown, 20_000);
    const markdown = clampText(f.markdown, 50_000);
    const flowSummary = clampText(f.summary, 600);
    if (userFlowMermaid || erdMermaid || markdown) {
      flowSeed = {
        summary: flowSummary || `App Flow & ERD untuk ${title}`,
        userFlowMermaid,
        erdMermaid,
        routeMapMarkdown,
        markdown:
          markdown ||
          [
            `# App Flow & ERD — ${title}`,
            userFlowMermaid
              ? `## User Flow\n\n\`\`\`mermaid\n${userFlowMermaid}\n\`\`\``
              : "",
            erdMermaid
              ? `## Database ERD\n\n\`\`\`mermaid\n${erdMermaid}\n\`\`\``
              : "",
            routeMapMarkdown ? `## Route Map\n\n${routeMapMarkdown}` : "",
          ]
            .filter(Boolean)
            .join("\n\n"),
      };
    }
  }

  let designSpecSeed: TemplateDesignSpecSeed | undefined;
  if (
    source.designSpec &&
    typeof source.designSpec === "object" &&
    !Array.isArray(source.designSpec)
  ) {
    const ds = source.designSpec as Record<string, unknown>;
    const markdown = clampText(ds.markdown, 50_000);
    const externalPrompt = clampText(ds.externalPrompt, 20_000);
    if (markdown || externalPrompt) {
      const rawPreset = clampText(ds.stylePreset, 20).toLowerCase();
      const stylePreset: DesignStylePreset = (
        ["auto", "clean", "dark", "editorial"].includes(rawPreset)
          ? rawPreset
          : "auto"
      ) as DesignStylePreset;
      designSpecSeed = {
        stylePreset,
        summary: clampText(ds.summary, 600) || `Design Spec untuk ${title}`,
        markdown,
        externalPrompt,
      };
    }
  }

  const db = getDb();
  const id = crypto.randomUUID();
  const now = Date.now();

  db.insert(customTemplates)
    .values({
      id,
      slug: uniqueSlug,
      title,
      summary,
      stackJson: JSON.stringify(stack),
      recommendedTarget,
      folderTree,
      installPrompt,
      prdSectionsJson: JSON.stringify(prdSections),
      tasksJson: JSON.stringify(tasksSeed),
      flowJson: flowSeed ? JSON.stringify(flowSeed) : "",
      designSpecJson: designSpecSeed ? JSON.stringify(designSpecSeed) : "",
      sourceProjectId: "imported",
      createdAt: now,
    })
    .run();

  const saved = db
    .select()
    .from(customTemplates)
    .where(eq(customTemplates.id, id))
    .get();

  if (!saved) {
    throw new Error("Gagal menyimpan blueprint impor ke database.");
  }

  return serializeCustomTemplateRow(saved);
}
