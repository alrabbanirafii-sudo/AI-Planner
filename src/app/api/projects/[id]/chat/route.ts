import crypto from "node:crypto";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { messages, prdVersions, projects } from "@/db/schema";
import { callLlmText } from "@/lib/llm";
import { generateParallelPrd, revisePrdWithPatch } from "@/lib/prd-engine";
import { saveNewPrdVersion } from "@/lib/prd-normalizer";
import { loadProjectBundle } from "@/lib/project-loader";
import { safeJsonParse } from "@/lib/serializers";
import { assertMaxLength } from "@/lib/security";
import { simulatePrdGeneration } from "@/lib/simulation";
import {
  ApiActionError,
  createSseOrJsonResponse,
  resolveReadyExecution,
} from "@/lib/sse-server";
import type { PrdSection } from "@/types/planner";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/chat">
) {
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as {
    message?: string;
    mode?: "revise_prd" | "ask_only";
    useSimulation?: boolean;
  };

  return createSseOrJsonResponse(request, async (report, signal) => {
    const userText = body.message?.trim() || "";
    if (!userText) {
      throw new ApiActionError("Pesan tidak boleh kosong.", 400);
    }
    try {
      assertMaxLength(userText, 8000, "Pesan");
    } catch (err) {
      throw new ApiActionError(
        err instanceof Error ? err.message : "Pesan terlalu panjang.",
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

    const { config, useSimulation } = resolveReadyExecution(
      body.useSimulation
    );

    const latestPrd = db
      .select()
      .from(prdVersions)
      .where(eq(prdVersions.projectId, id))
      .orderBy(desc(prdVersions.versionNumber))
      .get();

    const recentMessages = db
      .select()
      .from(messages)
      .where(eq(messages.projectId, id))
      .orderBy(asc(messages.createdAt))
      .all();

    const now = Date.now();
    const mode = body.mode === "ask_only" ? "ask_only" : "revise_prd";

    if (mode === "ask_only" && latestPrd) {
      report({
        step: 1,
        total: 1,
        label: "Menjawab pertanyaan terkait PRD...",
      });

      const reply = useSimulation
        ? `[Mode Template] Catatan diskusi diterima untuk "${project.title}": ${userText}. Jika ingin mengubah isi PRD secara langsung, aktifkan opsi perbarui PRD saat mengirim pesan.`
        : await callLlmText({
            config,
            systemPrompt:
              "Kamu adalah Product Architect berbahasa Indonesia. Jawab pertanyaan user secara ringkas, praktis, dan selaras dengan PRD proyek tanpa menggunakan em dash (—).",
            userPrompt: `Proyek: ${project.title}\n\nPRD Saat Ini:\n${latestPrd.markdown}\n\nPertanyaan User:\n${userText}`,
            thinkingLevel: "low",
            maxTokens: 4096,
            signal,
          });

      db.insert(messages)
        .values({
          id: crypto.randomUUID(),
          projectId: id,
          role: "user",
          content: userText,
          kind: "chat",
          metadataJson: "{}",
          createdAt: now,
        })
        .run();

      db.insert(messages)
        .values({
          id: crypto.randomUUID(),
          projectId: id,
          role: "assistant",
          content: reply,
          kind: "chat",
          metadataJson: JSON.stringify({ simulated: useSimulation }),
          createdAt: now + 1,
        })
        .run();

      return loadProjectBundle(id);
    }

    const prdOut = useSimulation
      ? simulatePrdGeneration({
          idea: project.idea,
          answers: [],
          existingTitle: project.title,
          revisionFeedback: userText,
        })
      : latestPrd
      ? await revisePrdWithPatch({
          config,
          projectTitle: project.title,
          currentSections: safeJsonParse<PrdSection[]>(
            latestPrd.sectionsJson,
            []
          ),
          currentPrdMarkdown: latestPrd.markdown,
          currentTechStackSummary: project.techStackSummary,
          currentRecommendedTarget: project.recommendedTarget,
          userFeedback: userText,
          recentChat: recentMessages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          reportProgress: report,
          signal,
        })
      : await generateParallelPrd({
          config,
          idea: project.idea,
          answers: [],
          extraInstruction: userText,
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
        content: userText,
        kind: "chat",
        metadataJson: "{}",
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
          `PRD diperbarui ke Versi ${saved.versionNumber}.`,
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
