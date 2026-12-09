import { NextResponse } from "next/server";
import { slugifyFilename } from "@/lib/export-builder";
import { buildBlueprintExportPayload } from "@/lib/template-service";

export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/templates/[slug]/export">
) {
  const { slug } = await ctx.params;
  const payload = buildBlueprintExportPayload(slug);
  if (!payload) {
    return NextResponse.json(
      { error: "Blueprint tidak ditemukan." },
      { status: 404 }
    );
  }

  const safeName = slugifyFilename(payload.blueprint.title || slug);
  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeName}.blueprint.json"`,
      "Cache-Control": "no-store",
    },
  });
}
