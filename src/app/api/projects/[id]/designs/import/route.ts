import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { designScreens, projects } from "@/db/schema";
import {
  appendDesignVersion,
  createDesignScreenWithVersion,
} from "@/lib/design-store";
import { loadProjectBundle } from "@/lib/project-loader";
import { assertMaxLength } from "@/lib/security";
import type { DesignDevice, DesignStylePreset } from "@/types/planner";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/designs/import">
) {
  try {
    const { id } = await ctx.params;
    const body = (await request.json().catch(() => ({}))) as {
      screenId?: string;
      screenName?: string;
      device?: DesignDevice;
      stylePreset?: DesignStylePreset;
      html?: string;
      summary?: string;
    };

    const html = body.html?.trim() || "";
    if (html.length < 20) {
      return NextResponse.json(
        { error: "Tempel kode HTML minimal 20 karakter." },
        { status: 400 }
      );
    }

    assertMaxLength(html, 150_000, "Kode HTML desain");
    assertMaxLength(body.screenName?.trim(), 120, "Nama layar");
    assertMaxLength(body.summary?.trim(), 250, "Ringkasan desain");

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

    const device: DesignDevice =
      body.device === "desktop" ? "desktop" : "mobile";
    const stylePreset: DesignStylePreset =
      body.stylePreset &&
      ["auto", "clean", "dark", "editorial"].includes(body.stylePreset)
        ? body.stylePreset
        : "auto";
    const summary =
      body.summary?.trim() || "Import HTML eksternal (Claude / v0 / Stitch)";

    let targetScreenId = body.screenId?.trim() || "";
    if (targetScreenId) {
      const existingScreen = db
        .select()
        .from(designScreens)
        .where(
          and(
            eq(designScreens.id, targetScreenId),
            eq(designScreens.projectId, id)
          )
        )
        .get();

      if (!existingScreen) {
        return NextResponse.json(
          { error: "Layar desain target tidak ditemukan di proyek ini." },
          { status: 404 }
        );
      }

      appendDesignVersion({
        screenId: existingScreen.id,
        projectId: id,
        device,
        stylePreset,
        prompt: "Import HTML eksternal",
        summary,
        html,
      });
    } else {
      targetScreenId = createDesignScreenWithVersion({
        projectId: id,
        screenName: body.screenName?.trim() || "Layar Eksternal",
        device,
        stylePreset,
        prompt: "Import HTML eksternal",
        summary,
        html,
      });
    }

    return NextResponse.json({
      ...loadProjectBundle(id),
      importedScreenId: targetScreenId,
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal mengimpor HTML eksternal.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
