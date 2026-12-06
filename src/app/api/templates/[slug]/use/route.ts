import { NextResponse } from "next/server";
import { getOrCreateSettings } from "@/db";
import { cloneTemplateToProject } from "@/lib/template-service";

export async function POST(
  _req: Request,
  ctx: RouteContext<"/api/templates/[slug]/use">
) {
  const { slug } = await ctx.params;
  const settingsRow = getOrCreateSettings();
  const project = cloneTemplateToProject({
    slug,
    preferredAgent: settingsRow.preferredAgent || "Antigravity",
  });

  if (!project) {
    return NextResponse.json(
      { error: "Template tidak ditemukan." },
      { status: 404 }
    );
  }

  return NextResponse.json({ project });
}
