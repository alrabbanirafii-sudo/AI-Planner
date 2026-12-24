import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import {
  bootstrapProjectGitRepo,
  resolveActiveGithubToken,
} from "@/lib/git-github";
import { serializeProject } from "@/lib/serializers";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/github/bootstrap">
) {
  try {
    const { id } = await ctx.params;
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      description?: string;
      isPrivate?: boolean;
      workspacePath?: string;
    };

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

    const result = await bootstrapProjectGitRepo({
      projectId: id,
      token,
      repoName: typeof body.name === "string" ? body.name : undefined,
      description:
        typeof body.description === "string" ? body.description : undefined,
      isPrivate: body.isPrivate !== false,
      workspacePath:
        typeof body.workspacePath === "string" ? body.workspacePath : undefined,
    });

    const db = getDb();
    const updated = db
      .select()
      .from(projects)
      .where(eq(projects.id, id))
      .get();

    return NextResponse.json(
      {
        ...result,
        project: updated ? serializeProject(updated) : undefined,
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal menyiapkan repo GitHub & Git lokal.";
    const status = message.includes("tidak ditemukan")
      ? 404
      : message.includes("401")
      ? 401
      : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
