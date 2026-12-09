import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { projects, tasks } from "@/db/schema";
import { serializeTask } from "@/lib/serializers";
import { assertMaxLength } from "@/lib/security";
import type { TaskStatus } from "@/types/planner";

function syncProjectProgressStatus(projectId: string) {
  const db = getDb();
  const project = db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();
  if (!project) return;

  const projectTasks = db
    .select({ status: tasks.status })
    .from(tasks)
    .where(eq(tasks.projectId, projectId))
    .all();

  if (projectTasks.length === 0) return;

  const allDone = projectTasks.every((t) => t.status === "done");
  const anyStarted = projectTasks.some(
    (t) =>
      t.status === "done" ||
      t.status === "in_progress" ||
      t.status === "failed"
  );

  const nextStatus = allDone
    ? "completed"
    : anyStarted
    ? "in_progress"
    : "planned";

  db.update(projects)
    .set({ status: nextStatus, updatedAt: Date.now() })
    .where(eq(projects.id, projectId))
    .run();
}

export async function PATCH(
  request: Request,
  ctx: RouteContext<"/api/tasks/[taskId]">
) {
  try {
    const { taskId } = await ctx.params;
    const body = (await request.json()) as {
      status?: string;
      notes?: string;
      antigravityPrompt?: string;
    };

    const db = getDb();
    const existing = db
      .select()
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .get();

    if (!existing) {
      return NextResponse.json(
        { error: "Task tidak ditemukan." },
        { status: 404 }
      );
    }

    if (typeof body.notes === "string") {
      assertMaxLength(body.notes, 4000, "Catatan task");
    }
    if (typeof body.antigravityPrompt === "string") {
      assertMaxLength(body.antigravityPrompt, 16000, "Prompt task");
    }

    const nextStatus: TaskStatus =
      body.status === "todo" ||
      body.status === "in_progress" ||
      body.status === "done" ||
      body.status === "failed"
        ? body.status
        : (existing.status as TaskStatus);

    db.update(tasks)
      .set({
        status: nextStatus,
        notes: typeof body.notes === "string" ? body.notes : existing.notes,
        antigravityPrompt:
          typeof body.antigravityPrompt === "string" &&
          body.antigravityPrompt.trim()
            ? body.antigravityPrompt.trim()
            : existing.antigravityPrompt,
        updatedAt: Date.now(),
      })
      .where(eq(tasks.id, taskId))
      .run();

    syncProjectProgressStatus(existing.projectId);

    const updated = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
    return NextResponse.json({
      task: updated ? serializeTask(updated) : null,
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal memperbarui task.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(
  _req: Request,
  ctx: RouteContext<"/api/tasks/[taskId]">
) {
  const { taskId } = await ctx.params;
  const db = getDb();
  const existing = db
    .select()
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .get();

  if (!existing) {
    return NextResponse.json(
      { error: "Task tidak ditemukan." },
      { status: 404 }
    );
  }

  db.delete(tasks).where(eq(tasks.id, taskId)).run();
  syncProjectProgressStatus(existing.projectId);
  return NextResponse.json({ deleted: true, id: taskId });
}
