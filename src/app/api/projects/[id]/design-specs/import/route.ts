import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { designSpecs, prdVersions, projects } from "@/db/schema";
import { loadProjectBundle } from "@/lib/project-loader";
import { assertMaxLength } from "@/lib/security";
import type { DesignStylePreset } from "@/types/planner";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/design-specs/import">
) {
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => null)) as {
    markdown?: unknown;
    summary?: unknown;
    stylePreset?: unknown;
    externalPrompt?: unknown;
  } | null;

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const markdown =
    typeof body.markdown === "string" ? body.markdown.trim() : "";
  const rawSummary =
    typeof body.summary === "string" ? body.summary.trim() : "";
  const rawPrompt =
    typeof body.externalPrompt === "string" ? body.externalPrompt.trim() : "";

  try {
    assertMaxLength(markdown, 100_000, "Isi DESIGN.md");
    assertMaxLength(rawSummary, 300, "Ringkasan DESIGN.md");
    assertMaxLength(rawPrompt, 20_000, "Prompt desain referensi");
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Input terlalu panjang." },
      { status: 400 }
    );
  }

  if (markdown.length < 30) {
    return NextResponse.json(
      { error: "Isi DESIGN.md wajib diisi (minimal 30 karakter)." },
      { status: 400 }
    );
  }

  const db = getDb();
  const project = db
    .select()
    .from(projects)
    .where(eq(projects.id, id))
    .get();

  if (!project) {
    return NextResponse.json(
      { error: "Proyek tidak ditemukan." },
      { status: 404 }
    );
  }

  const latestPrd = db
    .select()
    .from(prdVersions)
    .where(eq(prdVersions.projectId, id))
    .orderBy(desc(prdVersions.versionNumber))
    .get();

  const latestSpec = db
    .select()
    .from(designSpecs)
    .where(eq(designSpecs.projectId, id))
    .orderBy(desc(designSpecs.versionNumber))
    .get();

  const prdVersionNumber = latestPrd?.versionNumber || 0;
  const nextVersion = latestSpec ? latestSpec.versionNumber + 1 : 1;

  const validPresets: DesignStylePreset[] = [
    "auto",
    "clean",
    "dark",
    "editorial",
  ];
  const stylePreset: DesignStylePreset =
    typeof body.stylePreset === "string" &&
    validPresets.includes(body.stylePreset as DesignStylePreset)
      ? (body.stylePreset as DesignStylePreset)
      : "auto";

  const summary =
    rawSummary || "DESIGN.md impor eksternal / buatan coding agent";
  const externalPrompt =
    rawPrompt ||
    `Gunakan Design System final di DESIGN.md (v${nextVersion}) sebagai acuan utama untuk membangun antarmuka "${project.title}". Pastikan responsif mobile-first, kontras WCAG AA, dan seluruh state empty/loading/error tertangani.`;

  const now = Date.now();
  db.insert(designSpecs)
    .values({
      id: crypto.randomUUID(),
      projectId: id,
      prdVersionNumber,
      versionNumber: nextVersion,
      stylePreset,
      summary,
      markdown,
      externalPrompt,
      createdAt: now,
    })
    .run();

  db.update(projects)
    .set({ updatedAt: now })
    .where(eq(projects.id, id))
    .run();

  return NextResponse.json(loadProjectBundle(id), { status: 201 });
}
