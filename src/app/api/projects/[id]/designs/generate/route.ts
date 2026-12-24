import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { prdVersions, projects } from "@/db/schema";
import { generateDesignWithResilience } from "@/lib/design-engine";
import { createDesignScreenWithVersion } from "@/lib/design-store";
import { loadProjectBundle } from "@/lib/project-loader";
import { buildDesignGenerationUserPrompt } from "@/lib/prompts";
import { simulateDesignGeneration } from "@/lib/simulation";
import {
  ApiActionError,
  createSseOrJsonResponse,
  resolveReadyExecution,
} from "@/lib/sse-server";
import type { DesignDevice, DesignStylePreset } from "@/types/planner";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/designs/generate">
) {
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as {
    screenName?: string;
    customInstruction?: string;
    device?: DesignDevice;
    stylePreset?: DesignStylePreset;
    useSimulation?: boolean;
  };

  return createSseOrJsonResponse(request, async (report, signal) => {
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

    const { config, useSimulation } = resolveReadyExecution(
      body.useSimulation
    );

    const screenName = body.screenName?.trim() || "Beranda";
    const device: DesignDevice =
      body.device === "desktop" ? "desktop" : "mobile";
    const stylePreset: DesignStylePreset =
      body.stylePreset &&
      ["auto", "clean", "dark", "editorial"].includes(body.stylePreset)
        ? body.stylePreset
        : "auto";

    const designOut = useSimulation
      ? simulateDesignGeneration({
          idea: project.idea,
          screenName,
          device,
          stylePreset,
          existingTitle: project.title,
          revisionInstruction: body.customInstruction,
        })
      : await generateDesignWithResilience({
          config,
          userPrompt: buildDesignGenerationUserPrompt({
            idea: project.idea,
            screenName,
            device,
            stylePreset,
            prdMarkdown: latestPrd?.markdown,
            customInstruction: body.customInstruction,
          }),
          fallback: {
            projectTitle: project.title,
            screenName,
            summary: `Layar ${screenName}`,
          },
          reportProgress: report,
          stepStart: 1,
          totalSteps: 2,
          signal,
        });

    const screenId = createDesignScreenWithVersion({
      projectId: id,
      screenName: designOut.screenName || screenName,
      device,
      stylePreset,
      prompt: body.customInstruction?.trim() || `Buat layar ${screenName}`,
      summary: designOut.summary || `Layar ${screenName}`,
      html: designOut.html,
    });

    return {
      ...loadProjectBundle(id),
      createdScreenId: screenId,
      suggestedNextScreens: designOut.suggestedNextScreens || [],
      simulated: useSimulation,
    };
  });
}
