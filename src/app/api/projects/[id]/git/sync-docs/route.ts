import { NextResponse } from "next/server";
import {
  syncProjectDocsToWorkspace,
  syncTaskStatusesFromWorkspace,
} from "@/lib/git-github";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/git/sync-docs">
) {
  try {
    const { id } = await ctx.params;
    const body = (await request.json().catch(() => ({}))) as {
      workspacePath?: string;
      mode?: "push" | "pull_tasks";
    };

    const cleanPath =
      typeof body.workspacePath === "string" && body.workspacePath.trim()
        ? body.workspacePath.trim()
        : undefined;

    if (body.mode === "pull_tasks") {
      const pulled = syncTaskStatusesFromWorkspace(id, cleanPath);
      return NextResponse.json({
        pulled: true,
        ...pulled,
      });
    }

    const result = syncProjectDocsToWorkspace(id, cleanPath);

    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal menyinkronkan dokumen ke folder proyek.";
    const status = message.includes("tidak ditemukan") ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
