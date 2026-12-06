import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { designScreens } from "@/db/schema";
import { slugifyFilename } from "@/lib/export-builder";
import { loadProjectBundle } from "@/lib/project-loader";
import type { DesignDevice, DesignStylePreset } from "@/types/planner";

export async function PATCH(
  request: Request,
  ctx: RouteContext<"/api/designs/[screenId]">
) {
  try {
    const { screenId } = await ctx.params;
    const body = (await request.json()) as {
      name?: string;
      device?: DesignDevice;
      stylePreset?: DesignStylePreset;
    };

    const db = getDb();
    const existing = db
      .select()
      .from(designScreens)
      .where(eq(designScreens.id, screenId))
      .get();

    if (!existing) {
      return NextResponse.json(
        { error: "Layar desain tidak ditemukan." },
        { status: 404 }
      );
    }

    const nextName = body.name?.trim() || existing.name;
    const nextDevice: DesignDevice =
      body.device === "desktop" || body.device === "mobile"
        ? body.device
        : (existing.device as DesignDevice);
    const nextStyle: DesignStylePreset =
      body.stylePreset &&
      ["auto", "clean", "dark", "editorial"].includes(body.stylePreset)
        ? body.stylePreset
        : (existing.stylePreset as DesignStylePreset);

    db.update(designScreens)
      .set({
        name: nextName,
        slug: slugifyFilename(nextName),
        device: nextDevice,
        stylePreset: nextStyle,
        updatedAt: Date.now(),
      })
      .where(eq(designScreens.id, screenId))
      .run();

    return NextResponse.json(loadProjectBundle(existing.projectId));
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal memperbarui layar desain.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(
  _req: Request,
  ctx: RouteContext<"/api/designs/[screenId]">
) {
  const { screenId } = await ctx.params;
  const db = getDb();
  const existing = db
    .select()
    .from(designScreens)
    .where(eq(designScreens.id, screenId))
    .get();

  if (!existing) {
    return NextResponse.json(
      { error: "Layar desain tidak ditemukan." },
      { status: 404 }
    );
  }

  db.delete(designScreens).where(eq(designScreens.id, screenId)).run();
  return NextResponse.json({
    ...loadProjectBundle(existing.projectId),
    deletedId: screenId,
  });
}
