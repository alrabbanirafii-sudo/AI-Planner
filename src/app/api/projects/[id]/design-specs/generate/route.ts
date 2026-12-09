import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { designSpecs, prdVersions, projects } from "@/db/schema";
import { generateDesignSpec } from "@/lib/design-spec-engine";
import { loadProjectBundle } from "@/lib/project-loader";
import { assertMaxLength } from "@/lib/security";
import { simulateDesignSpec } from "@/lib/simulation";
import {
  ApiActionError,
  createSseOrJsonResponse,
  resolveReadyExecution,
} from "@/lib/sse-server";
import type { DesignStylePreset } from "@/types/planner";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/design-specs/generate">
) {
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as {
    stylePreset?: DesignStylePreset;
    customInstruction?: string;
    useSimulation?: boolean;
  };

  return createSseOrJsonResponse(request, async (report, signal) => {
    try {
      assertMaxLength(body.customInstruction, 2000, "Instruksi spesifikasi desain");
    } catch (err) {
      throw new ApiActionError(
        err instanceof Error ? err.message : "Instruksi terlalu panjang.",
        400
      );
    }

    const db = getDb();
    const project = db
      .select()
      .from(projects)
      .where(eq(projects.id, id))
      .get();

    if (!project) {
      throw new ApiActionError("Proyek tidak ditemukan.", 404);
    }

    const latestPrd = db
      .select()
      .from(prdVersions)
      .where(eq(prdVersions.projectId, id))
      .orderBy(desc(prdVersions.versionNumber))
      .get();

    const stylePreset: DesignStylePreset =
      body.stylePreset &&
      ["auto", "clean", "dark", "editorial"].includes(body.stylePreset)
        ? body.stylePreset
        : "auto";

    const { config, useSimulation } = resolveReadyExecution(
      body.useSimulation
    );

    const prdVersionNumber = latestPrd?.versionNumber || 0;

    const out = useSimulation
      ? simulateDesignSpec({
          projectTitle: project.title,
          idea: project.idea,
          stylePreset,
          prdVersionNumber,
          customInstruction: body.customInstruction,
        })
      : await generateDesignSpec({
          config,
          projectTitle: project.title,
          techStackSummary: project.techStackSummary,
          idea: project.idea,
          stylePreset,
          prdVersionNumber,
          prdMarkdown: latestPrd?.markdown,
          customInstruction: body.customInstruction,
          reportProgress: report,
          signal,
        });

    const latestSpec = db
      .select()
      .from(designSpecs)
      .where(eq(designSpecs.projectId, id))
      .orderBy(desc(designSpecs.versionNumber))
      .get();

    const nextVersion = latestSpec ? latestSpec.versionNumber + 1 : 1;
    const now = Date.now();

    db.insert(designSpecs)
      .values({
        id: crypto.randomUUID(),
        projectId: id,
        prdVersionNumber,
        versionNumber: nextVersion,
        stylePreset,
        summary: out.summary,
        markdown: out.markdown,
        externalPrompt: out.externalPrompt,
        createdAt: now,
      })
      .run();

    db.update(projects)
      .set({ updatedAt: now })
      .where(eq(projects.id, id))
      .run();

    return {
      ...loadProjectBundle(id),
      simulated: useSimulation,
    };
  });
}
