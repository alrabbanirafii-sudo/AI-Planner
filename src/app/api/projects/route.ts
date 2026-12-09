import crypto from "node:crypto";
import { connection, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  designScreens,
  messages,
  prdVersions,
  projects,
  tasks,
} from "@/db/schema";
import { generateDesignWithResilience } from "@/lib/design-engine";
import { createDesignScreenWithVersion } from "@/lib/design-store";
import { callLlmJson } from "@/lib/llm";
import { generateParallelPrd } from "@/lib/prd-engine";
import { saveNewPrdVersion } from "@/lib/prd-normalizer";
import {
  buildClarifyingUserPrompt,
  buildDesignGenerationUserPrompt,
  CLARIFYING_SYSTEM_PROMPT,
  type ClarifyingQuestionsOutput,
} from "@/lib/prompts";
import { serializeProject } from "@/lib/serializers";
import { assertMaxLength } from "@/lib/security";
import {
  simulateClarifyingQuestions,
  simulateDesignGeneration,
  simulatePrdGeneration,
} from "@/lib/simulation";
import {
  ApiActionError,
  createSseOrJsonResponse,
  resolveReadyExecution,
} from "@/lib/sse-server";
import type { DesignDevice, DesignStylePreset } from "@/types/planner";

export async function GET() {
  await connection();
  const db = getDb();
  const projectRows = db
    .select()
    .from(projects)
    .orderBy(desc(projects.updatedAt))
    .all();

  const allTasks = db
    .select({
      projectId: tasks.projectId,
      status: tasks.status,
    })
    .from(tasks)
    .all();

  const allPrds = db
    .select({
      projectId: prdVersions.projectId,
    })
    .from(prdVersions)
    .all();

  const allDesigns = db
    .select({
      projectId: designScreens.projectId,
    })
    .from(designScreens)
    .all();

  const taskStats = new Map<string, { total: number; done: number }>();
  for (const t of allTasks) {
    const entry = taskStats.get(t.projectId) || { total: 0, done: 0 };
    entry.total += 1;
    if (t.status === "done") entry.done += 1;
    taskStats.set(t.projectId, entry);
  }

  const prdCounts = new Map<string, number>();
  for (const p of allPrds) {
    prdCounts.set(p.projectId, (prdCounts.get(p.projectId) || 0) + 1);
  }

  const designCounts = new Map<string, number>();
  for (const d of allDesigns) {
    designCounts.set(d.projectId, (designCounts.get(d.projectId) || 0) + 1);
  }

  const enriched = projectRows.map((row) => {
    const tStats = taskStats.get(row.id) || { total: 0, done: 0 };
    return {
      ...serializeProject(row),
      prdVersionCount: prdCounts.get(row.id) || 0,
      designCount: designCounts.get(row.id) || 0,
      totalTasks: tStats.total,
      doneTasks: tStats.done,
    };
  });

  return NextResponse.json({ projects: enriched });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    idea?: string;
    mode?: "clarify" | "direct" | "design";
    device?: DesignDevice;
    stylePreset?: DesignStylePreset;
    useSimulation?: boolean;
  };

  return createSseOrJsonResponse(request, async (report) => {
    const idea = body.idea?.trim() || "";
    if (idea.length < 4) {
      throw new ApiActionError(
        "Ceritakan ide aplikasimu minimal beberapa kata.",
        400
      );
    }
    try {
      assertMaxLength(idea, 8000, "Ide aplikasi");
    } catch (err) {
      throw new ApiActionError(
        err instanceof Error ? err.message : "Ide aplikasi terlalu panjang.",
        400
      );
    }

    const mode =
      body.mode === "direct"
        ? "direct"
        : body.mode === "design"
        ? "design"
        : "clarify";

    const { config, useSimulation } = resolveReadyExecution(
      body.useSimulation
    );

    const db = getDb();
    const projectId = crypto.randomUUID();
    const now = Date.now();

    if (mode === "design") {
      const device: DesignDevice =
        body.device === "desktop" ? "desktop" : "mobile";
      const stylePreset: DesignStylePreset =
        body.stylePreset &&
        ["auto", "clean", "dark", "editorial"].includes(body.stylePreset)
          ? body.stylePreset
          : "auto";

      const designOut = useSimulation
        ? simulateDesignGeneration({
            idea,
            screenName: "Beranda",
            device,
            stylePreset,
          })
        : await generateDesignWithResilience({
            config,
            userPrompt: buildDesignGenerationUserPrompt({
              idea,
              screenName: "Beranda",
              device,
              stylePreset,
            }),
            fallback: {
              projectTitle: "Prototipe UI",
              screenName: "Beranda",
              summary: "Prototipe awal",
            },
            reportProgress: report,
            stepStart: 1,
            totalSteps: 2,
          });

      const title = designOut.projectTitle?.trim() || "Prototipe UI";

      db.insert(projects)
        .values({
          id: projectId,
          title,
          idea,
          status: "planned",
          techStackSummary: "HTML + Tailwind CSS Prototype",
          recommendedTarget: device === "mobile" ? "Mobile Web" : "Desktop Web",
          createdAt: now,
          updatedAt: now,
        })
        .run();

      db.insert(messages)
        .values({
          id: crypto.randomUUID(),
          projectId,
          role: "user",
          content: idea,
          kind: "chat",
          metadataJson: "{}",
          createdAt: now,
        })
        .run();

      createDesignScreenWithVersion({
        projectId,
        screenName: designOut.screenName || "Beranda",
        device,
        stylePreset,
        prompt: idea,
        summary: designOut.summary || "Prototipe awal",
        html: designOut.html,
      });

      const created = db
        .select()
        .from(projects)
        .where(eq(projects.id, projectId))
        .get();

      return {
        project: created ? serializeProject(created) : null,
        defaultTab: "design",
        suggestedNextScreens: designOut.suggestedNextScreens || [],
        simulated: useSimulation,
      };
    }

    if (mode === "direct") {
      const prdOut = useSimulation
        ? simulatePrdGeneration({ idea, answers: [] })
        : await generateParallelPrd({
            config,
            idea,
            answers: [],
            reportProgress: report,
            stepBase: 1,
            totalSteps: 4,
          });

      const title = prdOut.projectTitle?.trim() || "Proyek Baru";

      db.insert(projects)
        .values({
          id: projectId,
          title,
          idea,
          status: "planned",
          techStackSummary: prdOut.techStackSummary || "",
          recommendedTarget: prdOut.recommendedTarget || "",
          createdAt: now,
          updatedAt: now,
        })
        .run();

      db.insert(messages)
        .values({
          id: crypto.randomUUID(),
          projectId,
          role: "user",
          content: idea,
          kind: "chat",
          metadataJson: "{}",
          createdAt: now,
        })
        .run();

      const saved = saveNewPrdVersion({ projectId, output: prdOut });

      db.insert(messages)
        .values({
          id: crypto.randomUUID(),
          projectId,
          role: "assistant",
          content:
            prdOut.assistantReply ||
            `PRD Versi ${saved.versionNumber} telah dibuat.`,
          kind: "prd_update",
          metadataJson: JSON.stringify({
            versionNumber: saved.versionNumber,
            simulated: useSimulation,
          }),
          createdAt: now + 1,
        })
        .run();

      const created = db
        .select()
        .from(projects)
        .where(eq(projects.id, projectId))
        .get();

      return {
        project: created ? serializeProject(created) : null,
        simulated: useSimulation,
      };
    }

    report({
      step: 1,
      total: 2,
      label: "Menyiapkan 3 pertanyaan klarifikasi spesifik...",
    });

    const clarified = useSimulation
      ? simulateClarifyingQuestions(idea)
      : await callLlmJson<ClarifyingQuestionsOutput>({
          config,
          systemPrompt: CLARIFYING_SYSTEM_PROMPT,
          userPrompt: buildClarifyingUserPrompt(idea),
          thinkingLevel: "low",
          maxTokens: 4096,
        });

    report({
      step: 2,
      total: 2,
      label: "Menyimpan sesi brainstorming awal...",
    });

    const title = clarified.projectTitle?.trim() || "Proyek Baru";

    db.insert(projects)
      .values({
        id: projectId,
        title,
        idea,
        status: "clarifying",
        techStackSummary: "",
        recommendedTarget: "",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    db.insert(messages)
      .values({
        id: crypto.randomUUID(),
        projectId,
        role: "user",
        content: idea,
        kind: "chat",
        metadataJson: "{}",
        createdAt: now,
      })
      .run();

    db.insert(messages)
      .values({
        id: crypto.randomUUID(),
        projectId,
        role: "assistant",
        content:
          clarified.introMessage ||
          "Jawab beberapa pertanyaan singkat berikut agar PRD lebih akurat.",
        kind: "clarifying_questions",
        metadataJson: JSON.stringify({
          questions: clarified.questions || [],
          simulated: useSimulation,
        }),
        createdAt: now + 1,
      })
      .run();

    const created = db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .get();

    return {
      project: created ? serializeProject(created) : null,
      simulated: useSimulation,
    };
  });
}
