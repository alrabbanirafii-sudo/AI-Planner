import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import { slugifyFilename } from "@/lib/export-builder";
import { createGithubRepo, resolveActiveGithubToken } from "@/lib/git-github";
import { serializeProject } from "@/lib/serializers";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/github/repo">
) {
  try {
    const { id } = await ctx.params;
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      description?: string;
      isPrivate?: boolean;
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

    const token = resolveActiveGithubToken();
    if (!token) {
      return NextResponse.json(
        {
          error:
            "GitHub Token belum diatur. Simpan Personal Access Token di halaman Settings terlebih dahulu.",
        },
        { status: 400 }
      );
    }

    const repoName =
      typeof body.name === "string" && body.name.trim()
        ? body.name.trim()
        : slugifyFilename(project.title);

    const repo = await createGithubRepo({
      token,
      name: repoName,
      description:
        typeof body.description === "string" && body.description.trim()
          ? body.description.trim()
          : project.idea.slice(0, 200),
      isPrivate: body.isPrivate !== false,
    });

    db.update(projects)
      .set({
        githubRepo: repo.fullName,
        updatedAt: Date.now(),
      })
      .where(eq(projects.id, id))
      .run();

    const updated = db
      .select()
      .from(projects)
      .where(eq(projects.id, id))
      .get();

    return NextResponse.json(
      {
        repo,
        project: updated ? serializeProject(updated) : serializeProject(project),
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal membuat repo GitHub.";
    const status = message.includes("401") ? 401 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
