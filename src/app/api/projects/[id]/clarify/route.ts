import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { messages, projects } from "@/db/schema";
import { generateParallelPrd } from "@/lib/prd-engine";
import { saveNewPrdVersion } from "@/lib/prd-normalizer";
import { loadProjectBundle } from "@/lib/project-loader";
import { simulatePrdGeneration } from "@/lib/simulation";
import {
  ApiActionError,
  createSseOrJsonResponse,
  resolveReadyExecution,
} from "@/lib/sse-server";
import type { ClarifyingAnswer } from "@/types/planner";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/clarify">
) {
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as {
    answers?: ClarifyingAnswer[];
    extraInstruction?: string;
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

    const { config, useSimulation } = resolveReadyExecution(
      body.useSimulation
    );

    const answers = Array.isArray(body.answers) ? body.answers : [];
    const now = Date.now();

    const formattedAnswers =
      answers.length > 0
        ? answers
            .map(
              (a) =>
                `- **${a.question}**: ${
                  a.selectedLabels.join(", ") || "Disesuaikan"
                }${a.customNote ? ` (${a.customNote})` : ""}`
            )
            .join("\n")
        : "Langsung susun PRD v1 berdasarkan deskripsi ide awal.";

    const prdOut = useSimulation
      ? simulatePrdGeneration({
          idea: project.idea,
          answers,
          existingTitle: project.title,
        })
      : await generateParallelPrd({
          config,
          idea: project.idea,
          answers,
          extraInstruction: body.extraInstruction,
          existingTitle: project.title,
          reportProgress: report,
          stepBase: 1,
          totalSteps: 4,
          signal,
        });

    db.insert(messages)
      .values({
        id: crypto.randomUUID(),
        projectId: id,
        role: "user",
        content: formattedAnswers,
        kind: "clarifying_answers",
        metadataJson: JSON.stringify({ answers }),
        createdAt: now,
      })
      .run();

    const saved = saveNewPrdVersion({ projectId: id, output: prdOut });

    db.insert(messages)
      .values({
        id: crypto.randomUUID(),
        projectId: id,
        role: "assistant",
        content:
          prdOut.assistantReply ||
          `PRD Versi ${saved.versionNumber} berhasil disusun.`,
        kind: "prd_update",
        metadataJson: JSON.stringify({
          versionNumber: saved.versionNumber,
          simulated: useSimulation,
        }),
        createdAt: now + 1,
      })
      .run();

    return loadProjectBundle(id);
  });
}
