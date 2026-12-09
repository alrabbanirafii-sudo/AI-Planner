import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { prdVersions, projects } from "@/db/schema";
import { normalizePrdSections } from "@/lib/prd-normalizer";
import { loadProjectBundle } from "@/lib/project-loader";
import { assemblePrdMarkdown } from "@/lib/prompts";
import { assertMaxLength } from "@/lib/security";
import type { PrdSection } from "@/types/planner";

export async function PATCH(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/prd">
) {
  try {
    const { id } = await ctx.params;
    const body = (await request.json()) as {
      title?: string;
      sections?: PrdSection[];
      saveAsNewVersion?: boolean;
      summary?: string;
    };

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

    const latest = db
      .select()
      .from(prdVersions)
      .where(eq(prdVersions.projectId, id))
      .orderBy(desc(prdVersions.versionNumber))
      .get();

    if (!latest) {
      return NextResponse.json(
        { error: "Belum ada PRD untuk diedit." },
        { status: 400 }
      );
    }

    const sections = normalizePrdSections(body.sections);
    const title = body.title?.trim() || latest.title;
    assertMaxLength(title, 200, "Judul PRD");
    assertMaxLength(body.summary?.trim(), 500, "Ringkasan versi PRD");
    const markdown = assemblePrdMarkdown(title, sections);
    const now = Date.now();

    if (body.saveAsNewVersion) {
      db.insert(prdVersions)
        .values({
          id: crypto.randomUUID(),
          projectId: id,
          versionNumber: latest.versionNumber + 1,
          title,
          summary:
            body.summary?.trim() ||
            `Edit manual (Versi ${latest.versionNumber + 1})`,
          markdown,
          sectionsJson: JSON.stringify(sections),
          createdAt: now,
        })
        .run();
    } else {
      db.update(prdVersions)
        .set({
          title,
          markdown,
          sectionsJson: JSON.stringify(sections),
        })
        .where(eq(prdVersions.id, latest.id))
        .run();
    }

    db.update(projects)
      .set({ title, updatedAt: now })
      .where(eq(projects.id, id))
      .run();

    return NextResponse.json(loadProjectBundle(id));
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal menyimpan perubahan PRD.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
