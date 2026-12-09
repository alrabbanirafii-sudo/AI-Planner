import JSZip from "jszip";
import { buildAgentKickoffPrompt } from "@/lib/prompt-export";
import type {
  DesignScreen,
  PlannerPrdVersion,
  PlannerProject,
  PlannerTask,
} from "@/types/planner";

export { buildAgentKickoffPrompt };

export function slugifyFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "ai-planner-project";
}

export function buildTasksMarkdown(
  project: PlannerProject,
  tasks: PlannerTask[]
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

    lines.push(
      "**Prompt Siap Paste:**",
      "```text",
      task.antigravityPrompt,
      "```",
      ""
    );
  }

  return lines.join("\n");
}

export async function buildProjectZipBuffer(params: {
  project: PlannerProject;
  latestPrd: PlannerPrdVersion | undefined;
  tasks: PlannerTask[];
  designs?: DesignScreen[];
  selectedDesignVersions?: Record<string, number>;
  preferredAgent: string;
}): Promise<Buffer> {
  const {
    project,
    latestPrd,
    tasks,
    designs = [],
    selectedDesignVersions = {},
    preferredAgent,
  } = params;
  const zip = new JSZip();

  const prdContent =
    latestPrd?.markdown ||
    `# PRD: ${project.title}\n\nIde awal:\n${project.idea}\n`;

  zip.file("PRD.md", prdContent);
  zip.file("TASKS.md", buildTasksMarkdown(project, tasks));
  zip.file(
    "ANTIGRAVITY_START_PROMPT.md",
    buildAgentKickoffPrompt(project, latestPrd, tasks, preferredAgent)
  );

  if (tasks.length > 0) {
    const promptsDir = zip.folder("prompts");
    for (const task of tasks) {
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
        task.antigravityPrompt,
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
