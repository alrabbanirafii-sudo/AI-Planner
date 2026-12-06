import { NextResponse } from "next/server";
import { saveProjectAsCustomTemplate } from "@/lib/template-service";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/save-template">
) {
  try {
    const { id } = await ctx.params;
    const body = (await request.json().catch(() => ({}))) as {
      title?: string;
      summary?: string;
    };

    const template = saveProjectAsCustomTemplate({
      projectId: id,
      title: body.title,
      summary: body.summary,
    });

    if (!template) {
      return NextResponse.json(
        { error: "Proyek tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({ template });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal menyimpan template.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
