import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import {
  getLocalGitStatus,
  listGithubBranches,
  resolveActiveGithubToken,
} from "@/lib/git-github";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/git/status">
) {
  const { id } = await ctx.params;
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

  const local = getLocalGitStatus(project.workspacePath || "");
  const url = new URL(request.url);
  const includeBranches = url.searchParams.get("includeBranches") === "1";

  let remoteBranches: string[] = [];
  if (includeBranches && project.githubRepo) {
    const token = resolveActiveGithubToken();
    if (token) {
      try {
        remoteBranches = await listGithubBranches({
          token,
          repo: project.githubRepo,
        });
      } catch {
        remoteBranches = [];
      }
    }
  }

  return NextResponse.json({
    local,
    remoteBranches,
    githubRepo: project.githubRepo || "",
  });
}
