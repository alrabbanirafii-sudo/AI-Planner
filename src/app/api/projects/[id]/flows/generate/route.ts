import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { prdVersions, projectFlows, projects } from "@/db/schema";
import { generateProjectFlow } from "@/lib/flow-engine";
import { loadProjectBundle } from "@/lib/project-loader";
import { assertMaxLength } from "@/lib/security";
import { simulateProjectFlow } from "@/lib/simulation";
import {
  ApiActionError,
  createSseOrJsonResponse,
  resolveReadyExecution,
} from "@/lib/sse-server";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/flows/generate">
) {
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as {
    customInstruction?: string;
    useSimulation?: boolean;
  };

  return createSseOrJsonResponse(request, async (report, signal) => {
    try {
      assertMaxLength(body.customInstruction, 2000, "Instruksi flow");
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

    if (!latestPrd) {
      throw new ApiActionError(
        "Susun PRD terlebih dahulu sebelum membuat App Flow & ERD.",
        400
      );
    }

    const { config, useSimulation } = resolveReadyExecution(
      body.useSimulation
    );

    const out = useSimulation
      ? simulateProjectFlow({
          projectTitle: project.title,
          idea: project.idea,
          prdVersionNumber: latestPrd.versionNumber,
          customInstruction: body.customInstruction,
        })
      : await generateProjectFlow({
          config,
          projectTitle: project.title,
          techStackSummary: project.techStackSummary,
          prdVersionNumber: latestPrd.versionNumber,
          prdMarkdown: latestPrd.markdown,
          customInstruction: body.customInstruction,
          reportProgress: report,
          signal,
        });

    const latestFlow = db
      .select()
      .from(projectFlows)
      .where(eq(projectFlows.projectId, id))
      .orderBy(desc(projectFlows.versionNumber))
      .get();

    const nextVersion = latestFlow ? latestFlow.versionNumber + 1 : 1;
    const now = Date.now();

    db.insert(projectFlows)
      .values({
        id: crypto.randomUUID(),
        projectId: id,
        prdVersionNumber: latestPrd.versionNumber,
        versionNumber: nextVersion,
        summary: out.summary,
        userFlowMermaid: out.userFlowMermaid,
        erdMermaid: out.erdMermaid,
        routeMapMarkdown: out.routeMapMarkdown,
        markdown: out.markdown,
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
