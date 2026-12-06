import { NextResponse } from "next/server";
import {
  deleteCustomTemplate,
  findTemplateBySlug,
} from "@/lib/template-service";
import { BUILTIN_TEMPLATES } from "@/lib/templates-catalog";

export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/templates/[slug]">
) {
  const { slug } = await ctx.params;
  const template = findTemplateBySlug(slug);
  if (!template) {
    return NextResponse.json(
      { error: "Template tidak ditemukan." },
      { status: 404 }
    );
  }
  return NextResponse.json({ template });
}

export async function DELETE(
  _req: Request,
  ctx: RouteContext<"/api/templates/[slug]">
) {
  const { slug } = await ctx.params;
  if (BUILTIN_TEMPLATES.some((t) => t.slug === slug)) {
    return NextResponse.json(
      { error: "Template bawaan tidak dapat dihapus." },
      { status: 400 }
    );
  }

  const deleted = deleteCustomTemplate(slug);
  if (!deleted) {
    return NextResponse.json(
      { error: "Template kustom tidak ditemukan." },
      { status: 404 }
    );
  }

  return NextResponse.json({ deleted: true, slug });
}
