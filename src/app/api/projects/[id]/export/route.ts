import { NextRequest, NextResponse } from "next/server";
import {
  buildAgentKickoffPrompt,
  buildAgentsMd,
  buildProjectZipBuffer,
  buildTasksMarkdown,
  slugifyFilename,
} from "@/lib/export-builder";
import { loadProjectBundle } from "@/lib/project-loader";

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/projects/[id]/export">
) {
  const { id } = await ctx.params;
  const format = request.nextUrl.searchParams.get("format") || "prd";
  const versionParam = request.nextUrl.searchParams.get("version");
  const bundle = loadProjectBundle(id);

  if (!bundle) {
    return NextResponse.json(
      { error: "Proyek tidak ditemukan." },
      { status: 404 }
    );
  }

  const { project, prdVersions, tasks, designs, flows, designSpecs, settings } =
    bundle;
  const latestFlow = flows[0];
  const latestDesignSpec = designSpecs[0];
  const parsedVersion = versionParam ? Number(versionParam) : NaN;
  const targetPrd =
    Number.isFinite(parsedVersion) && parsedVersion > 0
      ? prdVersions.find((v) => v.versionNumber === parsedVersion) ||
        prdVersions[0]
      : prdVersions[0];

  const slug = slugifyFilename(project.title);
  const versionTag = targetPrd ? `-v${targetPrd.versionNumber}` : "";

  if (format === "design-html") {
    const screenId = request.nextUrl.searchParams.get("screenId");
    const screen =
      designs.find((d) => d.id === screenId) || designs[0];
    if (!screen || screen.versions.length === 0) {
      return NextResponse.json(
        { error: "Desain layar tidak ditemukan." },
        { status: 404 }
      );
    }
    const targetVer =
      Number.isFinite(parsedVersion) && parsedVersion > 0
        ? screen.versions.find((v) => v.versionNumber === parsedVersion) ||
          screen.versions[0]
        : screen.versions[0];
    const fileSlug = slugifyFilename(`${project.title}-${screen.name}`);
    return new NextResponse(targetVer.html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileSlug}-v${targetVer.versionNumber}.html"`,
        "Content-Security-Policy":
          "default-src 'none'; script-src 'unsafe-inline' https://cdn.tailwindcss.com; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src data: https:; connect-src 'none'; form-action 'none'; base-uri 'none'",
      },
    });
  }

  if (format === "prd") {
    const content =
      targetPrd?.markdown ||
      `# PRD: ${project.title}\n\nIde awal:\n${project.idea}\n`;
    return new NextResponse(content, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}${versionTag}-PRD.md"`,
      },
    });
  }

  if (format === "flow") {
    const content =
      latestFlow?.markdown ||
      `# App Flow: ${project.title}\n\nBelum ada diagram alur yang digenerate.\n`;
    return new NextResponse(content, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}-FLOW.md"`,
      },
    });
  }

  if (format === "design-spec") {
    const content =
      latestDesignSpec?.markdown ||
      `# Design Spec: ${project.title}\n\nBelum ada spesifikasi DESIGN.md yang digenerate.\n`;
    return new NextResponse(content, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}-DESIGN.md"`,
      },
    });
  }

  if (format === "agents-md") {
    const content = buildAgentsMd({
      project,
      latestPrd: targetPrd,
      latestFlow,
      latestDesignSpec,
      designs,
    });
    return new NextResponse(content, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="AGENTS.md"`,
      },
    });
  }

  if (format === "tasks") {
    const content = buildTasksMarkdown(project, tasks, {
      latestFlow,
      latestDesignSpec,
      designs,
    });
    return new NextResponse(content, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}${versionTag}-TASKS.md"`,
      },
    });
  }

  if (format === "agent-prompt") {
    const content = buildAgentKickoffPrompt(
      project,
      targetPrd,
      tasks,
      settings.preferredAgent,
      { latestFlow, latestDesignSpec, designs }
    );
    return new NextResponse(content, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
      },
    });
  }

  if (format === "zip") {
    const designVersionsParam =
      request.nextUrl.searchParams.get("designVersions") || "";
    const selectedDesignVersions: Record<string, number> = {};
    for (const pair of designVersionsParam.split(",")) {
      const [sId, vStr] = pair.split(":");
      const vNum = Number(vStr);
      if (sId && Number.isFinite(vNum) && vNum > 0) {
        selectedDesignVersions[sId] = vNum;
      }
    }

    const zipBuffer = await buildProjectZipBuffer({
      project,
      latestPrd: targetPrd,
      latestFlow,
      latestDesignSpec,
      tasks,
      designs,
      selectedDesignVersions,
      preferredAgent: settings.preferredAgent,
    });
    return new NextResponse(new Uint8Array(zipBuffer), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${slug}${versionTag}-vibe-bundle.zip"`,
      },
    });
  }

  return NextResponse.json(
    { error: "Format export tidak dikenal. Gunakan prd, tasks, agent-prompt, atau zip." },
    { status: 400 }
  );
}
