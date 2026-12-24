import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { prdVersions, projects } from "@/db/schema";
import { replaceProjectTasks } from "@/lib/prd-normalizer";
import { loadProjectBundle } from "@/lib/project-loader";
import { simulateTaskBreakdown } from "@/lib/simulation";
import {
  ApiActionError,
  createSseOrJsonResponse,
  resolveReadyExecution,
} from "@/lib/sse-server";
import { generateTaskPlanStage1 } from "@/lib/task-engine";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/tasks/generate">
) {
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as {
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

    if (!latestPrd) {
      throw new ApiActionError(
        "Susun PRD terlebih dahulu sebelum memecahnya menjadi Task Benchmark.",
        400
      );
    }

    const { config, useSimulation, preferredAgent } = resolveReadyExecution(
      body.useSimulation
    );

    const breakdown = useSimulation
      ? simulateTaskBreakdown({
          projectTitle: project.title,
          techStackSummary: project.techStackSummary,
          preferredAgent,
        })
      : await generateTaskPlanStage1({
          config,
          projectTitle: project.title,
          techStackSummary: project.techStackSummary,
          prdMarkdown: latestPrd.markdown,
          preferredAgent,
          reportProgress: report,
          signal,
        });

    report({
      step: 3,
      total: 3,
      label: "Menyimpan Task Benchmark...",
    });

    replaceProjectTasks({
      projectId: id,
      projectTitle: project.title,
      techStackSummary: project.techStackSummary,
      preferredAgent,
      generatedTasks: breakdown.tasks,
    });

    return {
      ...loadProjectBundle(id),
      summary: breakdown.summary,
      simulated: useSimulation,
      hasPendingEnrichment: !useSimulation,
    };
  });
}
