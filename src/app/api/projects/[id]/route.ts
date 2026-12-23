import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import { loadProjectBundle } from "@/lib/project-loader";
import { normalizeGithubRepo, validateWorkspacePath } from "@/lib/git-github";
import { assertMaxLength, isValidProjectStatus } from "@/lib/security";
import type { GitWorkflowMode } from "@/types/planner";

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
      gitWorkflowMode?: string;
      githubRepo?: string;
      workspacePath?: string;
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

    let nextGitWorkflowMode: GitWorkflowMode =
      existing.gitWorkflowMode === "none" ||
      existing.gitWorkflowMode === "solo_dev" ||
      existing.gitWorkflowMode === "feature_branch"
        ? (existing.gitWorkflowMode as GitWorkflowMode)
        : "solo_dev";
    if (typeof body.gitWorkflowMode === "string") {
      if (
        body.gitWorkflowMode === "none" ||
        body.gitWorkflowMode === "solo_dev" ||
        body.gitWorkflowMode === "feature_branch"
      ) {
        nextGitWorkflowMode = body.gitWorkflowMode;
      } else {
        return NextResponse.json(
          { error: "Mode Git workflow tidak valid." },
          { status: 400 }
        );
      }
    }

    const nextGithubRepo =
      typeof body.githubRepo === "string"
        ? normalizeGithubRepo(body.githubRepo)
        : existing.githubRepo;

    const nextWorkspacePath =
      typeof body.workspacePath === "string"
        ? validateWorkspacePath(body.workspacePath)
        : existing.workspacePath;

    db.update(projects)
      .set({
        title: body.title?.trim() || existing.title,
        status: nextStatus,
        gitWorkflowMode: nextGitWorkflowMode,
        githubRepo: nextGithubRepo,
        workspacePath: nextWorkspacePath,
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
