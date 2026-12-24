import JSZip from "jszip";
import {
  buildAgentKickoffPrompt,
  buildAgentsMd,
  suggestTaskBranchName,
  type ExportContextExtras,
} from "@/lib/prompt-export";
import type {
  DesignScreen,
  PlannerPrdVersion,
  PlannerProject,
  PlannerTask,
  ProjectDesignSpecVersion,
  ProjectFlowVersion,
} from "@/types/planner";

export { buildAgentKickoffPrompt, buildAgentsMd };

export function slugifyFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "ai-planner-project";
}

export function buildTaskContextNote(
  task: PlannerTask,
  contextExtras?: ExportContextExtras & { selectedDesignVersions?: Record<string, number> }
): string {
  if (!contextExtras) return "";
  const hints: string[] = [];

  if (contextExtras.latestFlow && (task.phaseNumber <= 2 || task.recommendedTier === "reasoning")) {
    hints.push("- Acuan Arsitektur & Alur: baca `FLOW.md` (User Flow, Peta Rute, dan ERD).");
  }

  const isUiTask =
    task.recommendedTier === "frontend" ||
    task.phaseNumber === 3 ||
    /ui|tampilan|halaman|komponen|layar|dashboard|form/i.test(task.title);

  if (isUiTask && contextExtras.latestDesignSpec) {
    hints.push("- Acuan UX & UI: baca `DESIGN.md` (inventaris layar, state matrix, dan delegasi/aturan visual agent).");
  }

  if (isUiTask && contextExtras.designs && contextExtras.designs.length > 0) {
    const fileRefs = contextExtras.designs.map((s) => {
      const reqVer = contextExtras.selectedDesignVersions?.[s.id];
      const ver =
        (reqVer ? s.versions.find((v) => v.versionNumber === reqVer) : undefined) ||
        s.versions[0];
      const safeSlug = slugifyFilename(s.slug || s.name || "screen");
      return `designs/${safeSlug}-v${ver?.versionNumber || 1}.html`;
    });
    hints.push(`- Acuan Prototipe Visual: ${fileRefs.join(", ")}`);
  }

  return hints.length > 0 ? `\n\nKonteks File Referensi:\n${hints.join("\n")}` : "";
}

export function buildTasksMarkdown(
  project: PlannerProject,
  tasks: PlannerTask[],
  contextExtras?: ExportContextExtras & { selectedDesignVersions?: Record<string, number> }
): string {
  if (tasks.length === 0) {
    return `# Task Benchmark: ${project.title}\n\nBelum ada daftar task yang digenerate.\n`;
  }

  const lines: string[] = [
    `# Task Benchmark: ${project.title}`,
    "",
    `- Stack: ${project.techStackSummary || "Sesuai PRD"}`,
    `- Total Task: ${tasks.length}`,
    `- Selesai: ${tasks.filter((t) => t.status === "done").length}`,
    "",
  ];

  let currentPhase = -1;
  for (const task of tasks) {
    if (task.phaseNumber !== currentPhase) {
      currentPhase = task.phaseNumber;
      lines.push(`## Fase ${task.phaseNumber}: ${task.phaseTitle}`, "");
    }

    const mark =
      task.status === "done" ? "x" : task.status === "failed" ? "!" : " ";
    lines.push(
      `### [${mark}] ${task.code}: ${task.title}`,
      "",
      `- **Kompleksitas:** ${task.complexity.toUpperCase()}`,
      `- **Rekomendasi Model:** ${task.recommendation.antigravityLabel} (${task.recommendation.recommendedModels.join(", ")})`,
      `- **Alasan Pemilihan Model:** ${task.recommendation.reason}`,
      ...(project.gitWorkflowMode === "feature_branch"
        ? [`- **Saran Branch:** \`${suggestTaskBranchName(task)}\``]
        : []),
      "",
      task.description,
      ""
    );

    if (task.acceptanceCriteria.length > 0) {
      lines.push("**Acceptance Criteria:**");
      for (const ac of task.acceptanceCriteria) {
        lines.push(`- ${ac}`);
      }
      lines.push("");
    }

    const promptWithContext = `${task.antigravityPrompt}${buildTaskContextNote(
      task,
      contextExtras
    )}`;

    lines.push(
      "**Prompt Siap Paste:**",
      "```text",
      promptWithContext,
      "```",
      ""
    );
  }

  return lines.join("\n");
}

export async function buildProjectZipBuffer(params: {
  project: PlannerProject;
  latestPrd: PlannerPrdVersion | undefined;
  latestFlow?: ProjectFlowVersion;
  latestDesignSpec?: ProjectDesignSpecVersion;
  tasks: PlannerTask[];
  designs?: DesignScreen[];
  selectedDesignVersions?: Record<string, number>;
  preferredAgent: string;
}): Promise<Buffer> {
  const {
    project,
    latestPrd,
    latestFlow,
    latestDesignSpec,
    tasks,
    designs = [],
    selectedDesignVersions = {},
    preferredAgent,
  } = params;
  const zip = new JSZip();

  const prdContent =
    latestPrd?.markdown ||
    `# PRD: ${project.title}\n\nIde awal:\n${project.idea}\n`;

  const contextExtras = {
    latestFlow,
    latestDesignSpec,
    designs,
    selectedDesignVersions,
  };

  zip.file("PRD.md", prdContent);
  zip.file(
    "AGENTS.md",
    buildAgentsMd({
      project,
      latestPrd,
      latestFlow,
      latestDesignSpec,
      designs,
    })
  );
  if (latestFlow) {
    zip.file("FLOW.md", latestFlow.markdown);
  }
  if (latestDesignSpec) {
    zip.file("DESIGN.md", latestDesignSpec.markdown);
  }
  zip.file("TASKS.md", buildTasksMarkdown(project, tasks, contextExtras));
  zip.file(
    "ANTIGRAVITY_START_PROMPT.md",
    buildAgentKickoffPrompt(
      project,
      latestPrd,
      tasks,
      preferredAgent,
      contextExtras
    )
  );

  if (tasks.length > 0) {
    const promptsDir = zip.folder("prompts");
    for (const task of tasks) {
      const promptWithContext = `${task.antigravityPrompt}${buildTaskContextNote(
        task,
        contextExtras
      )}`;
      const promptDoc = [
        `# ${task.code}: ${task.title}`,
        "",
        `- Fase: Fase ${task.phaseNumber} (${task.phaseTitle})`,
        `- Kompleksitas: ${task.complexity.toUpperCase()}`,
        `- Rekomendasi Model: ${task.recommendation.antigravityLabel} (${task.recommendation.recommendedModels.join(", ")})`,
        `- Alasan: ${task.recommendation.reason}`,
        "",
        "## Prompt Siap Paste",
        "",
        "```text",
        promptWithContext,
        "```",
        "",
      ].join("\n");
      const safeCode = slugifyFilename(task.code).toUpperCase();
      promptsDir?.file(`${safeCode}.md`, promptDoc);
    }
  }

  if (designs.length > 0) {
    const designsDir = zip.folder("designs");
    for (const screen of designs) {
      const requestedVerNum = selectedDesignVersions[screen.id];
      const chosenVer =
        (requestedVerNum
          ? screen.versions.find((v) => v.versionNumber === requestedVerNum)
          : undefined) || screen.versions[0];
      if (chosenVer) {
        const safeScreenSlug = slugifyFilename(screen.slug || screen.name || "screen");
        designsDir?.file(
          `${safeScreenSlug}-v${chosenVer.versionNumber}.html`,
          chosenVer.html
        );
      }
    }
  }

  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
