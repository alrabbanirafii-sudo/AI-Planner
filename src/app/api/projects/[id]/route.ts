import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import { loadProjectBundle } from "@/lib/project-loader";
import { assertMaxLength, isValidProjectStatus } from "@/lib/security";

export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/projects/[id]">
) {
  const { id } = await ctx.params;
  const bundle = loadProjectBundle(id);
  if (!bundle) {
    return NextResponse.json(
      { error: "Proyek tidak ditemukan." },
      { status: 404 }
    );
  }
  return NextResponse.json(bundle);
}

export async function PATCH(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]">
) {
  try {
    const { id } = await ctx.params;
    const body = (await request.json()) as {
      title?: string;
      status?: string;
    };

    const db = getDb();
    const existing = db
      .select()
      .from(projects)
      .where(eq(projects.id, id))
      .get();

    if (!existing) {
      return NextResponse.json(
        { error: "Proyek tidak ditemukan." },
        { status: 404 }
      );
    }

    if (typeof body.title === "string" && body.title.trim()) {
      assertMaxLength(body.title.trim(), 200, "Judul proyek");
    }

    let nextStatus = existing.status;
    if (typeof body.status === "string" && body.status.trim()) {
      const candidate = body.status.trim();
      if (!isValidProjectStatus(candidate)) {
        return NextResponse.json(
          { error: "Status proyek tidak valid." },
          { status: 400 }
        );
      }
      nextStatus = candidate;
    }

    db.update(projects)
      .set({
        title: body.title?.trim() || existing.title,
        status: nextStatus,
        updatedAt: Date.now(),
      })
      .where(eq(projects.id, id))
      .run();

    const bundle = loadProjectBundle(id);
    return NextResponse.json(bundle);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal memperbarui proyek.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(
  _req: Request,
  ctx: RouteContext<"/api/projects/[id]">
) {
  const { id } = await ctx.params;
  const db = getDb();
  const existing = db
    .select()
    .from(projects)
    .where(eq(projects.id, id))
    .get();

  if (!existing) {
    return NextResponse.json(
      { error: "Proyek tidak ditemukan." },
      { status: 404 }
    );
  }

  db.delete(projects).where(eq(projects.id, id)).run();
  return NextResponse.json({ deleted: true, id });
}
