import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  designScreens,
  designVersions,
  prdVersions,
  projects,
} from "@/db/schema";
import { generateDesignWithResilience } from "@/lib/design-engine";
import { appendDesignVersion } from "@/lib/design-store";
import { loadProjectBundle } from "@/lib/project-loader";
import { buildDesignRevisionUserPrompt } from "@/lib/prompts";
import { simulateDesignGeneration } from "@/lib/simulation";
import {
  ApiActionError,
  createSseOrJsonResponse,
  resolveReadyExecution,
} from "@/lib/sse-server";
import type { DesignDevice, DesignStylePreset } from "@/types/planner";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/designs/[screenId]/revise">
) {
  const { screenId } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as {
    instruction?: string;
    device?: DesignDevice;
    stylePreset?: DesignStylePreset;
    useSimulation?: boolean;
  };

  return createSseOrJsonResponse(request, async (report, signal) => {
    const instruction = body.instruction?.trim() || "";
    if (!instruction) {
      throw new ApiActionError(
        "Tuliskan perubahan desain yang kamu inginkan.",
        400
      );
    }

    const db = getDb();
    const screen = db
      .select()
      .from(designScreens)
      .where(eq(designScreens.id, screenId))
      .get();

    if (!screen) {
      throw new ApiActionError("Layar desain tidak ditemukan.", 404);
    }

    const project = db
      .select()
      .from(projects)
      .where(eq(projects.id, screen.projectId))
      .get();

    if (!project) {
      throw new ApiActionError("Proyek tidak ditemukan.", 404);
    }

    const latestVersion = db
      .select()
      .from(designVersions)
      .where(eq(designVersions.screenId, screenId))
      .orderBy(desc(designVersions.versionNumber))
      .get();

    const latestPrd = db
      .select()
      .from(prdVersions)
      .where(eq(prdVersions.projectId, project.id))
      .orderBy(desc(prdVersions.versionNumber))
      .get();

    const { config, useSimulation } = resolveReadyExecution(
      body.useSimulation
    );

    const device: DesignDevice =
      body.device === "desktop" || body.device === "mobile"
        ? body.device
        : (screen.device as DesignDevice);
    const stylePreset: DesignStylePreset =
      body.stylePreset &&
      ["auto", "clean", "dark", "editorial"].includes(body.stylePreset)
        ? body.stylePreset
        : (screen.stylePreset as DesignStylePreset);

    const designOut = useSimulation
      ? simulateDesignGeneration({
          idea: project.idea,
          screenName: screen.name,
          device,
          stylePreset,
          existingTitle: project.title,
          revisionInstruction: instruction,
        })
      : await generateDesignWithResilience({
          config,
          userPrompt: buildDesignRevisionUserPrompt({
            projectTitle: project.title,
            screenName: screen.name,
            device,
            stylePreset,
            currentHtml: latestVersion?.html || "",
            instruction,
            prdMarkdown: latestPrd?.markdown,
          }),
          fallback: {
            projectTitle: project.title,
            screenName: screen.name,
            summary: `Revisi: ${instruction.slice(0, 48)}`,
          },
          reportProgress: report,
          stepStart: 1,
          totalSteps: 2,
          signal,
        });

    const versionNumber = appendDesignVersion({
      screenId,
      projectId: project.id,
      device,
      stylePreset,
      prompt: instruction,
      summary: designOut.summary || `Revisi: ${instruction.slice(0, 48)}`,
      html: designOut.html,
    });

    return {
      ...loadProjectBundle(project.id),
      updatedVersionNumber: versionNumber,
      suggestedNextScreens: designOut.suggestedNextScreens || [],
      simulated: useSimulation,
    };
  });
}
