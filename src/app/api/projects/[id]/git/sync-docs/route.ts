import { NextResponse } from "next/server";
import { syncProjectDocsToWorkspace } from "@/lib/git-github";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/git/sync-docs">
) {
  try {
    const { id } = await ctx.params;
    const body = (await request.json().catch(() => ({}))) as {
      workspacePath?: string;
    };

    const result = syncProjectDocsToWorkspace(
      id,
      typeof body.workspacePath === "string" && body.workspacePath.trim()
        ? body.workspacePath.trim()
        : undefined
    );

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
