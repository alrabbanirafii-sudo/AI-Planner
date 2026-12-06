import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { tasks } from "@/db/schema";
import { LlmError } from "@/lib/llm";
import { serializeTask } from "@/lib/serializers";
import { ApiActionError, resolveReadyExecution } from "@/lib/sse-server";
import { enrichSingleTaskPrompt } from "@/lib/task-engine";

export async function POST(
  _request: Request,
  ctx: RouteContext<"/api/tasks/[taskId]/prompt">
) {
  try {
    const { taskId } = await ctx.params;
    const { config, useSimulation, preferredAgent } = resolveReadyExecution();

    const db = getDb();
    const existing = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
    if (!existing) {
      return NextResponse.json(
        { error: "Task tidak ditemukan." },
        { status: 404 }
      );
    }

    if (!useSimulation) {
      await enrichSingleTaskPrompt({
        config,
        taskId,
        preferredAgent,
      });
    }

    const updated = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
    return NextResponse.json({
      task: updated ? serializeTask(updated) : null,
    });
  } catch (err) {
    if (err instanceof ApiActionError) {
      return NextResponse.json(
        err.userMessage
          ? { error: err.code, message: err.userMessage }
          : { error: err.code },
        { status: err.status }
      );
    }
    if (err instanceof LlmError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg =
      err instanceof Error ? err.message : "Gagal mempertajam prompt task.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
