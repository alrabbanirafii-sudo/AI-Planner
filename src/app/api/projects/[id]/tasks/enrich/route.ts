import { loadProjectBundle } from "@/lib/project-loader";
import {
  createSseOrJsonResponse,
  resolveReadyExecution,
} from "@/lib/sse-server";
import { enrichProjectTasksStage2 } from "@/lib/task-engine";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/tasks/enrich">
) {
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as {
    force?: boolean;
  };

  return createSseOrJsonResponse(request, async (report, signal) => {
    const { config, useSimulation, preferredAgent } = resolveReadyExecution();

    if (useSimulation) {
      return {
        ...loadProjectBundle(id),
        enrichedCount: 0,
        totalTarget: 0,
      };
    }

    const stats = await enrichProjectTasksStage2({
      config,
      projectId: id,
      preferredAgent,
      force: Boolean(body.force),
      reportProgress: report,
      signal,
    });

    return {
      ...loadProjectBundle(id),
      ...stats,
    };
  });
}
