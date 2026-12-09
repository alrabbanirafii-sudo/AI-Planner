import crypto from "node:crypto";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  customTemplates,
  messages,
  prdVersions,
  projects,
  tasks,
} from "@/db/schema";
import { slugifyFilename } from "@/lib/export-builder";
import { replaceProjectTasks, saveNewPrdVersion } from "@/lib/prd-normalizer";
import { safeJsonParse, serializeProject, serializeTask } from "@/lib/serializers";
import { BUILTIN_TEMPLATES } from "@/lib/templates-catalog";
import type {
  PrdSection,
  StarterTemplate,
  TemplateTaskSeed,
} from "@/types/planner";

function serializeCustomTemplateRow(
  row: typeof customTemplates.$inferSelect
): StarterTemplate {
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

  db.insert(messages)
    .values({
      id: crypto.randomUUID(),
      projectId,
      role: "assistant",
      content: `Proyek dibuat dari template "${template.title}". PRD dan daftar task bawaan sudah siap di panel/tab Dokumen PRD dan tab Task Benchmark. Kamu bisa langsung minta penyesuaian lewat chat ini.`,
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
        summary: `Versi awal dari template ${template.title}`,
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

  const installPrompt = [
    `[Prompt Install Template Pribadi: ${cleanTitle}]`,
    "",
    `Role: Senior Fullstack Engineer untuk membangun "${cleanTitle}" dari awal di folder workspace ini.`,
    "",
    `Stack Acuan: ${stack.join(" + ")}`,
    `Ringkasan: ${cleanSummary}`,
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
