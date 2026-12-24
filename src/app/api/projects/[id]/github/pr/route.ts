import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { projects, tasks } from "@/db/schema";
import {
  createGithubPullRequest,
  resolveActiveGithubToken,
  syncTaskStatusesFromWorkspace,
} from "@/lib/git-github";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/projects/[id]/github/pr">
) {
  try {
    const { id } = await ctx.params;
    const body = (await request.json().catch(() => ({}))) as {
      head?: string;
      base?: string;
      title?: string;
      body?: string;
    };

    const db = getDb();
    const project = db
      .select()
      .from(projects)
      .where(eq(projects.id, id))
      .get();

    if (!project) {
      return NextResponse.json(
        { error: "Proyek tidak ditemukan." },
        { status: 404 }
      );
    }

    if (!project.githubRepo) {
      return NextResponse.json(
        { error: "Tautkan atau buat repo GitHub terlebih dahulu." },
        { status: 400 }
      );
    }

    const token = resolveActiveGithubToken();
    if (!token) {
      return NextResponse.json(
        {
          error:
            "GitHub Token belum diatur. Simpan Personal Access Token di halaman Settings terlebih dahulu.",
        },
        { status: 400 }
      );
    }

    const head = typeof body.head === "string" ? body.head.trim() : "";
    const base =
      typeof body.base === "string" && body.base.trim()
        ? body.base.trim()
        : "main";
    if (!head) {
      return NextResponse.json(
        { error: "Branch asal (head) wajib diisi." },
        { status: 400 }
      );
    }

    if (project.workspacePath) {
      try {
        syncTaskStatusesFromWorkspace(id, project.workspacePath);
      } catch {
        // Ignore workspace read errors while creating PR
      }
    }

    const projectTasks = db
      .select()
      .from(tasks)
      .where(eq(tasks.projectId, id))
      .orderBy(asc(tasks.phaseNumber), asc(tasks.orderIndex))
      .all();

    const defaultBodyLines = [
      `## Ringkasan Perubahan (${head} -> ${base})`,
      "",
      `Proyek: **${project.title}**`,
      "",
    ];

    const doneTasks = projectTasks.filter((t) => t.status === "done");
    const activeTasks = projectTasks.filter((t) => t.status === "in_progress");

    if (doneTasks.length > 0 || activeTasks.length > 0) {
      defaultBodyLines.push("### Progres Task AI-Planner");
      for (const t of doneTasks) {
        defaultBodyLines.push(`- [x] \`${t.code}\` ${t.title}`);
      }
      for (const t of activeTasks) {
        defaultBodyLines.push(`- [ ] \`${t.code}\` ${t.title} (in progress)`);
      }
      defaultBodyLines.push("");
    }

    defaultBodyLines.push(
      "### Checklist Verifikasi",
      "- [ ] Build, typecheck, dan lint lulus tanpa error",
      "- [ ] Perubahan sudah dites di lokal"
    );

    const prTitle =
      typeof body.title === "string" && body.title.trim()
        ? body.title.trim()
        : `feat: merge ${head} into ${base}`;
    const prBody =
      typeof body.body === "string" && body.body.trim()
        ? body.body.trim()
        : defaultBodyLines.join("\n");

    const pr = await createGithubPullRequest({
      token,
      repo: project.githubRepo,
      title: prTitle,
      body: prBody,
      head,
      base,
    });

    return NextResponse.json({ pr }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal membuat Pull Request GitHub.";
    const status = message.includes("401") ? 401 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
